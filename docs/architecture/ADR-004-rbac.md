# ADR-004 RBAC
Roles (workspace scope): OWNER > ADMIN > MANAGER > MEMBER > VIEWER.
Permission matrix lives server-side in `apps/api/src/common/rbac/permissions.ts`:
- VIEWER: read projects/tasks/comments.
- MEMBER: + create/edit tasks, comment, upload.
- MANAGER: + create/edit/archive projects, manage labels, invite members.
- ADMIN: + manage roles/settings/billing, remove members.
- OWNER: all + delete workspace, transfer ownership, plan changes.
Enforced in services via RbacService.assert(workspaceId, userId, permission) after membership lookup. Frontend hides controls as UX only.
