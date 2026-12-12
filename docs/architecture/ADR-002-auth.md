# ADR-002 Authentication & sessions
Decision: bcryptjs password hashing (cost 12); short-lived JWT access tokens (15m) + rotating opaque refresh tokens stored hashed (SHA-256) in DB with expiry and revocation on logout; email-verification and password-reset tokens stored hashed, single-use, expiring. Auth endpoints rate-limited; generic errors to prevent account enumeration.
Alternatives rejected: session cookies-only (fine too, but JWT+refresh suits separate API origin/mobile later); storing raw refresh tokens (unsafe).
