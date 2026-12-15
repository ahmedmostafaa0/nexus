# Nexus deployment guide

Production stack: **Neon PostgreSQL** (database), **NestJS API** (Node 22),
**Next.js web** (Node 22), optional **Cloudinary storage**, optional
**SMTP**, optional **Stripe**. No Docker is required for local development or
deployment. This guide is hosting-agnostic: any platform that runs Node 22
processes (containers, VMs, PaaS) works — set the environment variables below
and run the commands in order.

## Recommended hosting architecture

Nexus is a monorepo with **two deployable services** from one repository.
Deploy them separately; do not assume one service can host both:

| Service | What it is | Runs as |
|---|---|---|
| Web (`apps/web`) | Next.js 15 frontend (has a server-rendered route, `/projects/[projectId]`) | **Vercel** project `nexus` (Hobby plan — free, no credit card required) |
| API (`apps/api`) | NestJS + Socket.IO backend | **Railway** service `nexus-server` (Free plan — $0, no credit card required); a long-lived Node process with WebSocket support |

**Why two services:** the API must run as one long-lived process — it holds
Socket.IO connections, in-memory presence/throttling state, and the due-date
reminder cron. Serverless/request-scoped platforms (Vercel Functions,
Netlify Functions, scale-to-zero tiers) cannot run it. The web app, by
contrast, is a standard Next.js deployment.

**Railway Free limits to plan around** (verified on railway.com/pricing):
$0/month with $5 usage credits, **no credit card required**, and the Free
plan does not expire. Per service: 1 vCPU / **0.5 GB RAM**, **1 replica**
(matches the single-instance constraint), 500 MB volume max, **no custom
domains** (use the `*.up.railway.app` URL), and services **sleep after
5–10 minutes without outbound traffic**, waking on the next request.
Consequences: due-date reminders may be delayed while asleep (the scan
catches up on wake and de-dupes, and a single replica prevents double cron
runs); Socket.IO clients reconnect after wake. RAM is enough for staging
but not generous — watch Railway metrics if the API is OOM-killed.

**Providers evaluated and rejected** (official pricing/docs, 2026-12-13):
the requirement is *free with no payment card anywhere*:
- **Render** — free services require a payment method (suspended without
  one) and **block outbound SMTP 25/465/587** on free instances.
- **Fly.io** — Free plan states "Credit card required".
- **Northflank** — Sandbox tier requires a valid payment method.
- **Koyeb** — pricing page lists no free compute tier.
- **Vercel for the API** — serverless functions cannot hold Socket.IO
  connections or run the in-process cron; Vercel hosts the web only.

Verified on Railway Free (Dec 2026 staging): outbound SMTP on ports 587 and
465 times out — the egress drops both, so Gmail SMTP cannot deliver from
Railway. Use the Brevo HTTPS API (`BREVO_API_KEY`, see the Brevo section
below) on Railway; failures remain loud in logs (never silent). Both apps bind the
platform-injected `$PORT` (web defaults 3000, API 4000), and the health
probe targets `GET /api/health`. Database stays on Neon.

## 1. Provision Neon PostgreSQL

1. Create a Neon project (free tier is enough to start).
2. Copy the **pooled** connection string → `DATABASE_URL`.
3. Copy the **direct** connection string → `DIRECT_URL`.
   Both must target the same database/branch. Keep them secret; never commit them.
4. Pooled URL is for app runtime; Direct URL is used by Prisma migrations
   (Prisma 6 `directUrl`), which pooled connections cannot perform reliably.

## 2. Configure environment variables

Copy `.env.example` values into your platform's secret store. Required in
production (`NODE_ENV=production`) — the API refuses to boot without them:

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Neon pooled connection string |
| `DIRECT_URL` | Neon direct connection string (migrations) |
| `JWT_SECRET` | ≥32-char random secret. Generate: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `JWT_REFRESH_SECRET` | ≥32-char random secret (generate separately) |
| `WEB_URL` | Public web origin, e.g. `https://app.example.com` (no localhost) |
| `CORS_ORIGIN` | Comma-separated deployed web origins (no localhost) |
| `PORT` | Port the API listens on (platform-dependent) |

Optional:

| Variable | Purpose |
|---|---|
| `BREVO_API_KEY`, `BREVO_FROM` (optional) | Brevo HTTPS API email delivery — preferred transport when set (required on Railway, whose egress blocks SMTP). `BREVO_FROM` defaults to `SMTP_FROM`, then `SMTP_USER`, and must be a Brevo-verified sender address |
| `SMTP_HOST/PORT/USER/PASS/FROM` | SMTP email delivery (Gmail setup below), used only when `BREVO_API_KEY` is unset. Unset in production = mail dropped with an error log; unset in development = dev transport discards mail |
| `STORAGE_DRIVER=cloudinary` + `CLOUDINARY_CLOUD_NAME/API_KEY/API_SECRET` | Cloudinary uploads (durable, ADR-008). Unset/`local` = disk under `UPLOAD_DIR` (fine for single-instance dev; uploads are lost on ephemeral redeploys) |
| `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_PRO`, `STRIPE_PRICE_BUSINESS` | **Stripe Sandbox billing (test keys only — live `sk_live_…` keys are rejected at startup).** Unset = clearly-labeled test stub. Webhook URL: `https://<api-host>/api/billing/webhook` (events listed in the Stripe Sandbox section below) |
| `ENABLE_SWAGGER=true` | Opt in to `/api/docs` in production (disabled by default) |
| `DUE_REMINDERS_ENABLED=false` | Disable the due-date reminder scan |

Web app (root `.env` locally; Vercel project env vars when deployed). ⚠️ `NEXT_PUBLIC_*` values are
baked in at **build time** — set them before building the web app, and rebuild
redeploy the web service whenever they change:

```
NEXT_PUBLIC_API_URL=https://<api-host>/api
NEXT_PUBLIC_SOCKET_URL=https://<api-host>
```

## 3. Apply migrations (before first boot)

```bash
npm ci
npm run db:deploy     # prisma migrate deploy — applies committed migrations, non-destructive
npm run build         # API then web
```

`db:deploy` never resets or deletes data. Schema changes must go through
`prisma migrate dev` (local) → commit the migration → `db:deploy` (CI/prod).
Never use `prisma db push` in production.

## 4. Start services

Exact per-service commands (install once at the repo root — npm workspaces):

```bash
# API — build, migrate (release step), then start (binds $PORT, default 4000)
npm --workspace @nexus/api run build        # nest build → dist/main.js
npm run db:deploy                           # release step, before/with deploy
npm --workspace @nexus/api run start        # node dist/main.js

# Web — build (NEXT_PUBLIC_* must already be set), then start (binds $PORT, default 3000)
npm --workspace @nexus/web run build        # next build
npm --workspace @nexus/web run start        # next start
```

**Railway (API):** the service `nexus-server` is connected to the GitHub
repo (`ahmedmostafaa0/nexus`, branch `master`) and auto-deploys on every
push. Its build/start commands come from **`railpack.json`** at the repo
root (that file is authoritative): build =
`npm ci && npm run db:generate && npm --workspace @nexus/api run build`;
start = `npm run db:deploy && npm --workspace @nexus/api run start`.
Railway injects `PORT`; health-check path is `/api/health`, replicas stay
at 1, and all §2 variables live in the service's environment settings.
**Vercel (web):** project `nexus` is likewise GitHub-connected (Root
Directory `apps/web`, build `next build`, install `npm install`, Node
22.x) and auto-deploys on push to `master`. Set `NEXT_PUBLIC_API_URL` /
`NEXT_PUBLIC_SOCKET_URL` to the deployed Railway URL **before** a
production build (changing them later requires a redeploy — they are
baked in at build time).

Health check: `GET /api/health` → `200 {status:"ok"}`; returns `503` when the
database is unreachable. Point your platform's health/readiness probe here.

## 5. Deployment order (first deploy & upgrades)

1. Provision/verify Neon; set env vars on both services.
2. Run `npm run db:deploy` (migrations) — safe to re-run; applied migrations are skipped.
3. Build API and web; start API; verify `/api/health`.
4. Start web with the production `NEXT_PUBLIC_*` URLs.
5. Smoke-test: register → create workspace → create task → invite (check email
   arrives) → upload/download an attachment.
6. Configure Stripe webhook (if billing enabled) pointing at the API.

## Local development (no Docker)

1. `npm install`
2. Copy `.env.example` to the **repo-root `.env`** (the single local env
   file — NestJS, Prisma via the root `db:*` scripts, Jest, and Next.js all
   load it from there) and put your Neon connection strings in it.
   For throwaway local work you can create a separate Neon branch.
3. `npm run db:setup` — generate client, apply migrations, seed demo data
   (seed refuses to run with `NODE_ENV=production`).
4. `npm run dev` — API on :4000, web on :3000.

## GitHub repository setup

The repo lives on GitHub as the private repository
`ahmedmostafaa0/nexus` (branch `master`); Vercel and Railway both
auto-deploy from pushes to `master` (see §4). For a fresh fork/clone, the
equivalent setup is:

```bash
# Option A — GitHub CLI: create a private repo, add the remote, push
gh repo create nexus --private --source=. --remote=origin --push

# Option B — manual (github.com → New repository → Create, private)
git remote add origin https://github.com/<username>/nexus.git
git push -u origin master
```

1. Create a private GitHub repository and push (commands above). The
   default branch used by CI and both deployments is `master`; never
   force-push over existing history.
2. `.gitignore` excludes all `.env*` files (except `.env.example` with
   placeholders only), `node_modules`, `.next`, `dist`, `uploads`, and `*.db`.
   Before the first push, run `git status` and confirm no `.env*` (other than
   `.env.example`) is staged.
3. CI (`.github/workflows/ci.yml`) runs on push/PR: spins up an ephemeral
   PostgreSQL 16 service, applies migrations with `npm run db:deploy`, builds
   API + web, lints, and runs all tests. Its JWT values are throwaway CI-only
   fixtures scoped to that ephemeral database — never reuse them anywhere real.
4. Never commit real secrets; rotate any secret that was ever committed.

## Brevo HTTPS API setup (email, preferred on Railway)

Railway Free egress blocks outbound SMTP 587/465 (verified in staging logs:
connection timeouts), so Gmail SMTP cannot deliver from Railway. When
`BREVO_API_KEY` is set, the mailer sends via the Brevo HTTPS API
(`POST https://api.brevo.com/v3/smtp/email`) instead; SMTP settings are
then ignored. Verified against Brevo's official pricing page (Dec 2026):
the Free plan is **$0 forever (“Free forever, no credit card needed”),
300 emails/day**, an ongoing plan, not a trial. A single sender **email
address** can be verified with a confirmation email — no owned domain or
DNS step for that route (domain authentication with SPF/DKIM is a
separate, optional route that improves deliverability). Note: with a
personal sender address (no authenticated domain), messages may land in
spam more often — check before debugging credentials. Also note Brevo
may hold a new account's sending until its automatic account review
approves it (“senders need to be approved” on the pricing FAQ) — if the
API returns HTTP 401/403 right after signup, complete any verification
Brevo shows in the dashboard and wait for approval, then retest.

Setup (free account, no card):

1. Create a free account at [brevo.com](https://www.brevo.com) and stay
   on the Free plan — decline any paid upgrade prompts; never enter card
   details.
2. **Verify your sender email address** (Settings → Senders → add the
   address → click the confirmation link sent to that inbox). This
   single-address route needs inbox access only; no DNS. The verified
   address is what you put in `BREVO_FROM` (or leave unset to fall back to
   `SMTP_FROM`/`SMTP_USER`).
3. Create the API key (Settings → SMTP & API → **API Keys** →
   “Generate a new API key”, name it e.g. `nexus-mailer`). **Permissions —
   give it the minimum needed:** if the creation screen offers a scope/
   permission picker (newer Brevo accounts), choose the **Transactional
   Email send** permission only (OAuth scope `transactional.email:write`)
   and leave everything else off (no Contacts, Campaigns, stats/logs
   beyond sending, no account settings). If your account only offers the
   classic all-access API key (`xkeysib-…`), that is acceptable — it is
   the standard key this integration expects; keep it server-side only,
   and rotate it from the same screen if it ever leaks. Do **not** use
   the SMTP key (`xkeysib-…` SMTP credentials) — Nexus calls the HTTPS
   API, so it needs the **API key**. Set `BREVO_API_KEY` plus optionally
   `BREVO_FROM=<verified sender email>`. Never commit the key or paste
   it into chat.
4. Restart/redeploy the API and test: register a new account and confirm
   the verification email arrives (check spam too). Password resets and
   workspace invitations use the same transport. Delivery failures (HTTP
   errors) are logged with recipient/subject only — never message
   bodies, links, or keys.

## Gmail SMTP setup (email)

Nexus can also send mail via Nodemailer + SMTP when `BREVO_API_KEY` is
unset and the host permits outbound SMTP. Gmail works without a custom
domain:

1. On the Google account that will send mail, enable **2-Step Verification**
   (Google Account → Security).
2. Create an **App Password** (Google Account → Security → App passwords):
   a 16-character password used only for SMTP. It is *not* the account
   password. Treat it like a secret — host env vars only, never commit.
3. Set on the API host:
   - `SMTP_HOST=smtp.gmail.com`
   - `SMTP_PORT=465` (implicit TLS) or `587` (STARTTLS) — both supported
   - `SMTP_USER=<gmail address>`
   - `SMTP_PASS=<app password>`
   - `SMTP_FROM="Nexus <<gmail address>>"` — must match the account (or a
     verified "Send as" alias), otherwise Gmail rewrites/rejects the header.
4. Restart the API and test: register a new account and confirm the
   verification email arrives. Password resets and workspace invitations use
   the same transport. If SMTP is unset in production, mail is dropped and an
   error is logged (recipient/subject only — never message bodies or tokens).
5. Consumer Gmail limits sending (roughly 500 recipients/day; Workspace
   accounts are higher). Fine for launch; move to a transactional provider
   when volume grows. Check the account's Sent/labels folder and spam if a
   test message seems missing before debugging credentials. A
   `535-5.7.8 Username and Password not accepted` log line means Gmail
   rejected the credentials: regenerate the App Password, make sure
   `SMTP_USER` is the full Gmail address, and enter the App Password
   **without** the display spaces (Gmail shows it grouped in 4s).

## Cloudinary setup (file storage)

1. Create a free Cloudinary cloud (dashboard.cloudary.com). Copy the cloud
   name, API key, and API secret from the dashboard's API Keys page.
2. Set on the API host: `STORAGE_DRIVER=cloudinary`,
   `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
   These are server-only: the SDK is used solely in the API, and secrets are
   never sent to the frontend.
3. **Check your plan's maximum upload size** (Cloudinary console →
   Settings → Upload). Free-plan clouds cap file size (10MB); Nexus accepts
   up to 25MB and the allowed types are images, PDF, plain text/Markdown,
   Office documents, and ZIP (enforced server-side, with workspace
   membership + plan storage quota checked before upload). Files larger than
   the plan limit are rejected by Cloudinary and surfaced as a generic
   upload-failed error.
4. Files are stored as Cloudinary **raw** resources (public_id = the
   server-generated storage key). Raw covers every allowed type without
   transcoding; no image transforms are applied. Downloads are proxied
   through the API after a membership check — raw URLs are never returned to
   clients.
5. Real integration test (staging): restart the API with the variables set →
   sign in → open a task → attach a small file → download it → delete it →
   confirm in the Cloudinary Media Library that the raw resource appears and
   is removed after deletion. The driver is unit-tested with a mocked SDK;
   this live pass is still required once (see Known operational limits).

## Stripe Sandbox setup (billing)

Billing runs exclusively against an **isolated Stripe Sandbox** account —
never live keys, never real payments. The API refuses to boot if
`STRIPE_SECRET_KEY` starts with `sk_live_` or `rk_live_`. Test-mode Checkout
and the Customer Portal behave the same as in production Stripe, but
entitlements are granted **only** by signed webhooks — never by the browser
returning to `?billing=success`.

1. Create a free Stripe account and work in **Test mode** (dashboard toggle).
   No payment information is needed for test mode; do not enter card details
   anywhere, and never enable live mode for this project.
2. Create products matching the existing plan design — **Pro** ($12/mo) and
   **Business** ($25/mo) monthly recurring prices. Copy each Price ID
   (`price_…`) into `STRIPE_PRICE_PRO` / `STRIPE_PRICE_BUSINESS` on the API
   host. (The app displays these same prices; the Price IDs are the source
   of truth for what Checkout charges.)
3. Copy the **test** secret key (`sk_test_…`) from Developers → API keys into
   `STRIPE_SECRET_KEY` (API host env only — never a `NEXT_PUBLIC_*` variable,
   never commit it).
4. After the API is deployed, add a webhook endpoint in Developers →
   Webhooks: `https://<railway-host>/api/billing/webhook`, subscribed to:
   `checkout.session.completed`, `customer.subscription.created`,
   `customer.subscription.updated`, `customer.subscription.deleted`,
   `invoice.payment_failed`, `invoice.payment_succeeded`.
   Copy **that endpoint's** signing secret (`whsec_…`) into the API host's
   `STRIPE_WEBHOOK_SECRET`. Do not reuse a local Stripe CLI forwarding secret
   for the deployed endpoint.
5. Test (Sandbox only): sign in as a workspace Owner/Admin → Settings →
   Billing → Upgrade → test card `4242 4242 4242 4242` (any future expiry,
   any CVC) → back in Settings the plan updates once the webhook lands
   (seconds). Failure paths: `4000 0000 0000 0002` (declined),
   `4000 0000 0000 9995` (insufficient funds → `invoice.payment_failed` →
   subscription status `past_due`). Cancellation/expiry arrives via
   `customer.subscription.deleted` → plan returns to FREE. **Manage
   subscription** (Settings → Billing) opens the Stripe Customer Portal for
   plan changes and cancellation.
6. Troubleshooting: `Invalid Stripe webhook signature` = the
   `STRIPE_WEBHOOK_SECRET` doesn't belong to the endpoint that sent the
   event (the API verifies against the exact raw body). Plan unchanged after
   a test payment = check the endpoint's delivery log (Stripe dashboard →
   Developers → Webhooks → your endpoint) and the API logs. Duplicate
   deliveries are safe: processed event IDs are recorded in the database and
   ignored on redelivery.

## Rollback

- **Code:** redeploy the previous commit/build. Keep the previous API/web
  build artifacts (or git commits) until the new deploy is verified.
- **Database:** Prisma migrations are forward-only. `db:deploy` skips
  already-applied migrations and running it again is safe. Never edit an
  applied migration file and never use `prisma db push` in production.
  Prefer additive migrations so an older build can keep running against a
  newer schema during rollback.
- **If a migration breaks production:** restore from Neon point-in-time
  recovery (creates a new branch) or roll forward with a corrective
  migration. Test the restore path on staging before you need it.

## Backups

- Neon point-in-time recovery retention depends on your plan — confirm the
  window in the Neon console (Project → Settings) and enable the highest
  retention your plan allows.
- Create a manual Neon branch before any risky migration.
- For an off-platform logical backup, dump via the direct connection:
  `pg_dump "$DIRECT_URL" > nexus-backup.sql` from a trusted machine (never
  commit the dump if it contains user data; store encrypted).
- Uploaded files live in Cloudinary (or local disk if that driver is used —
  local-disk uploads are **not** backed up by database backups).

## Known operational limits

- **Single API instance.** Presence, throttling counters, and Socket.IO rooms
  are in-memory. Running multiple instances behind a load balancer requires a
  Redis-backed Socket.IO adapter and shared throttling (not implemented).
  Redis is **not** required today; do not assume horizontal scaling works.
- **Due-date reminders** run as an in-process cron on the API instance
  (every 10 minutes, de-duped per assignee/task). With multiple instances,
  run the scan on one instance only or move it to a queue worker.
- **File uploads** default to local disk; use the Cloudinary driver in
  production unless the instance has durable storage. Downloads are proxied
  through the API after a membership check (raw Cloudinary URLs are never
  handed to clients).
- **Live external integrations** (Gmail SMTP, Cloudinary, Stripe Sandbox) are
  implemented and unit/integration-tested with mocks; none is claimed working
  against the real service until its staging verification passes (a real
  delivered email, a real upload/download round-trip, a Sandbox checkout
  whose webhook updates the plan). The Stripe test stub is only a fallback
  for when no Sandbox keys are configured — it never runs when
  `STRIPE_SECRET_KEY` is set.

## Free-plan cost summary (verified 2026-12-13, official sources)

| Service | Purpose | Required plan | Payment card required? |
|---|---|---|---|
| Vercel | Frontend (`nexus`) | Hobby (free) | **No** — vercel.com/pricing |
| Railway | Backend (`nexus-server`) | Free ($0, $5/mo credits) | **No** — railway.com/pricing |
| Neon | PostgreSQL | Free | No — existing free project runs without a payment method |
| Cloudinary | File storage | Free cloud | No card to create the free cloud (confirm in console at signup) |
| Brevo | Email (primary, HTTPS API) | Free plan ($0 forever, 300 emails/day) | **No** — brevo.com/pricing: “Free forever, no credit card needed” |
| Gmail | Email (SMTP fallback) | Existing Google account | No paid service |
| Stripe Sandbox | Billing (test mode only) | Free Sandbox account | No — test mode needs no payment information; live keys are banned in this project |

Total required cost: **$0** — no paid trials, no billing activation, no card
verification. Providers rejected for requiring a card or blocking free-tier
SMTP: Render, Fly.io, Northflank (see hosting architecture above).

## Staging checklist (deployed state — for a fresh staging environment)

The production staging deployment described in §4–§5 is live; this
checklist records how it was provisioned and what a fresh environment
needs. **Accounts & integrations:**
- [x] GitHub: private repo `ahmedmostafaa0/nexus`, code pushed, CI green
- [x] Neon: project/branch; pooled + direct connection strings configured
- [x] Brevo: free account (no card), sender email verified, API key set
      (Gmail App Password only if using the SMTP fallback)
- [x] Cloudinary: cloud created; keys configured; plan limits checked
- [x] Stripe Sandbox: test-mode products/prices (Pro $12/mo, Business
      $25/mo), webhook endpoint registered against the deployed API
- [x] Hosting: Vercel project `nexus` (Hobby, free, no card) + Railway
      service `nexus-server` (Free, no card; 1 replica; `*.up.railway.app`
      URL), both auto-deploying from `master`

**Configuration**
- [ ] API host env vars set (table in §2): `NODE_ENV=production`, pooled
      `DATABASE_URL`, direct `DIRECT_URL`, freshly generated `JWT_SECRET` +
      `JWT_REFRESH_SECRET` (never reuse local/CI values)
- [ ] `CORS_ORIGIN` / `WEB_URL` = deployed HTTPS web origin(s), no localhost
- [ ] `BREVO_API_KEY` set (plus optional `BREVO_FROM`); `STORAGE_DRIVER=cloudinary` + `CLOUDINARY_*` set
- [ ] Web host: `NEXT_PUBLIC_API_URL` / `NEXT_PUBLIC_SOCKET_URL` set **before**
      the web build

**Deploy & verify**
- [ ] `npm run db:deploy` against staging Neon (uses `DIRECT_URL`)
- [ ] Build + start API → `GET https://<api-host>/api/health` returns 200
- [ ] Build + start web → open the staging URL in a browser
- [ ] Smoke test: register → verification email arrives via Brevo (check inbox + spam) → sign in →
      create workspace + task → invite teammate (email arrives) → attach a
      file, download it, delete it (Cloudinary) → realtime update in a second
      browser window
- [ ] If anything fails: read API host logs (never log secrets), fix env vars,
      redeploy; roll back per the Rollback section if needed
