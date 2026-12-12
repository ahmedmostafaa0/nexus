import { ROLE_PERMISSIONS, hasPermission } from './permissions';

describe('RBAC permission matrix', () => {
  it('viewer is read-only', () => {
    expect(hasPermission('VIEWER', 'workspace:read')).toBe(true);
    expect(hasPermission('VIEWER', 'task:create')).toBe(false);
    expect(hasPermission('VIEWER', 'project:create')).toBe(false);
  });

  it('member can create tasks but not projects or billing', () => {
    expect(hasPermission('MEMBER', 'task:create')).toBe(true);
    expect(hasPermission('MEMBER', 'task:update')).toBe(true);
    expect(hasPermission('MEMBER', 'project:create')).toBe(false);
    expect(hasPermission('MEMBER', 'members:manage')).toBe(false);
    expect(hasPermission('MEMBER', 'billing:manage')).toBe(false);
  });

  it('manager can create projects and invite', () => {
    expect(hasPermission('MANAGER', 'project:create')).toBe(true);
    expect(hasPermission('MANAGER', 'members:invite')).toBe(true);
    expect(hasPermission('MANAGER', 'members:manage')).toBe(false);
    expect(hasPermission('MANAGER', 'workspace:delete')).toBe(false);
  });

  it('admin manages members and billing but cannot delete workspace', () => {
    expect(hasPermission('ADMIN', 'members:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'billing:manage')).toBe(true);
    expect(hasPermission('ADMIN', 'workspace:delete')).toBe(false);
  });

  it('owner has every permission', () => {
    const all = Object.values(ROLE_PERMISSIONS).flat().length;
    expect(all).toBeGreaterThan(15);
    expect(hasPermission('OWNER', 'workspace:delete')).toBe(true);
    expect(hasPermission('OWNER', 'project:delete')).toBe(true);
  });
});
