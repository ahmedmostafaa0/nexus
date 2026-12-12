import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { Membership, Role } from '@prisma/client';
import { PrismaService } from '../prisma.service';
import { hasPermission, Permission } from './permissions';

@Injectable()
export class RbacService {
  constructor(private readonly prisma: PrismaService) {}

  /** Verify the user belongs to the workspace. Never trust a client-supplied workspaceId alone. */
  async getMembership(workspaceId: string, userId: string): Promise<Membership> {
    const membership = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId } },
    });
    if (!membership) throw new ForbiddenException('You do not have access to this workspace');
    return membership;
  }

  async assert(workspaceId: string, userId: string, permission: Permission): Promise<Membership> {
    const membership = await this.getMembership(workspaceId, userId);
    if (!hasPermission(membership.role, permission)) {
      throw new ForbiddenException(`Role ${membership.role} cannot perform ${permission}`);
    }
    return membership;
  }

  async assertMinRole(workspaceId: string, userId: string, minRole: Role): Promise<Membership> {
    const rank: Record<Role, number> = { VIEWER: 0, MEMBER: 1, MANAGER: 2, ADMIN: 3, OWNER: 4 };
    const membership = await this.getMembership(workspaceId, userId);
    if (rank[membership.role] < rank[minRole]) {
      throw new ForbiddenException(`Requires at least ${minRole} role`);
    }
    return membership;
  }

  async assertWorkspaceExists(workspaceId: string): Promise<void> {
    const ws = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!ws) throw new NotFoundException('Workspace not found');
  }
}
