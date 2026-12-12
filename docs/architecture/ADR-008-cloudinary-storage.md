# ADR-008 Cloudinary file storage

Context: the production storage driver was S3-compatible (`@aws-sdk/client-s3`).
The owner elected Cloudinary instead of AWS before first deployment.

Decision: replace the S3 driver with a Cloudinary driver behind the existing
`StorageService` interface (ADR-006), enabled with `STORAGE_DRIVER=cloudinary`
plus `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`, `CLOUDINARY_API_SECRET`.
Files upload as **raw** resources whose public_id is the server-generated key
(`<workspaceId>/<uuid>-<safeName>`), so any allowed MIME type round-trips
unchanged and no DB schema change is needed. Downloads are fetched server-side
from the delivery URL and proxied through the API after the membership check;
raw URLs are never returned to clients. Misconfiguration fails fast at startup
(env validation + service constructor), never silently falls back to disk.

Consequences:
- `@aws-sdk/client-s3` (25 packages) removed; `cloudinary` SDK added instead.
- Raw delivery URLs are unguessable (UUID keys) but public-by-URL if leaked;
  the API proxy + membership gate is the enforcement point. Signed/authenticated
  delivery can be layered on later without changing the interface.
- Images are stored raw (no Cloudinary transforms); acceptable for attachments.
- Local-disk driver remains the zero-config development default.
