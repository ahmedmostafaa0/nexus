import { Role } from '@prisma/client';

export type Permission =
  | 'workspace:read' | 'workspace:update' | 'workspace:delete'
  | 'members:invite' | 'members:manage' | 'members:remove'
  | 'billing:manage'
  | 'project:create' | 'project:update' | 'project:delete' | 'project:archive'
  | 'task:create' | 'task:update' | 'task:delete' | 'task:archive'
  | 'comment:create' | 'comment:delete'
  | 'file:upload' | 'file:delete'
  | 'label:manage';

/** Server-side permission matrix (ADR-004). Frontend hiding is UX only. */
export const ROLE_PERMISSIONS: Record<Role, Permission[]> = {
  VIEWER: ['workspace:read'],
  MEMBER: [
    'workspace:read',
    'task:create', 'task:update', 'task:archive',
    'comment:create', 'file:upload',
  ],
  MANAGER: [
    'workspace:read', 'members:invite',
    'project:create', 'project:update', 'project:archive',
    'task:create', 'task:update', 'task:delete', 'task:archive',
    'comment:create', 'comment:delete',
    'file:upload', 'file:delete', 'label:manage',
  ],
  ADMIN: [
    'workspace:read', 'workspace:update', 'members:invite', 'members:manage', 'members:remove',
    'billing:manage',
    'project:create', 'project:update', 'project:delete', 'project:archive',
    'task:create', 'task:update', 'task:delete', 'task:archive',
    'comment:create', 'comment:delete',
    'file:upload', 'file:delete', 'label:manage',
  ],
  OWNER: [
    'workspace:read', 'workspace:update', 'workspace:delete',
    'members:invite', 'members:manage', 'members:remove', 'billing:manage',
    'project:create', 'project:update', 'project:delete', 'project:archive',
    'task:create', 'task:update', 'task:delete', 'task:archive',
    'comment:create', 'comment:delete',
    'file:upload', 'file:delete', 'label:manage',
  ],
};

export function hasPermission(role: Role, permission: Permission): boolean {
  return ROLE_PERMISSIONS[role]?.includes(permission) ?? false;
}
