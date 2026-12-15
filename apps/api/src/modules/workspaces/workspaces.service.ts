import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Role } from '@prisma/client';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { MailerService } from '../../common/services/mailer.service';
import { BillingService } from '../billing/billing.service';
import { NotificationsService } from '../notifications/notifications.service';
import { CreateWorkspaceDto, UpdateWorkspaceDto } from './workspaces.dto';

function slugify(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'workspace';
}
function hashToken(token: string) { return createHash('sha256').update(token).digest('hex'); }

@Injectable()
export class WorkspacesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly mailer: MailerService,
    private readonly billing: BillingService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  async create(userId: string, dto: CreateWorkspaceDto) {
    const base = slugify(dto.name);
    let slug = base;
    let n = 2;
    while (await this.prisma.workspace.findUnique({ where: { slug } })) slug = `${base}-${n++}`;
    const workspace = await this.prisma.$transaction(async (tx) => {
      const ws = await tx.workspace.create({
        data: { name: dto.name, slug, description: dto.description ?? null, color: dto.color ?? null, ownerId: userId },
      });
      await tx.membership.create({ data: { workspaceId: ws.id, userId, role: Role.OWNER } });
      await tx.subscription.create({ data: { workspaceId: ws.id, plan: 'FREE', status: 'active' } });
      await tx.activityLog.create({
        data: { workspaceId: ws.id, actorId: userId, action: 'workspace.created', entityType: 'workspace', entityId: ws.id },
      });
      return ws;
    });
    return workspace;
  }

  async listForUser(userId: string) {
    const memberships = await this.prisma.membership.findMany({
      where: { userId },
      include: { workspace: { include: { subscription: true } } },
      orderBy: { workspace: { createdAt: 'asc' } },
    });
    return memberships.map((m) => ({ ...m.workspace, role: m.role, membershipId: m.id }));
  }

  async getOne(workspaceId: string, userId: string) {
    const membership = await this.rbac.getMembership(workspaceId, userId);
    const workspace = await this.prisma.workspace.findUnique({
      where: { id: workspaceId },
      include: { subscription: true },
    });
    if (!workspace) throw new NotFoundException('Workspace not found');
    return { ...workspace, role: membership.role };
  }

  async update(workspaceId: string, userId: string, dto: UpdateWorkspaceDto) {
    await this.rbac.assert(workspaceId, userId, 'workspace:update');
    return this.prisma.workspace.update({
      where: { id: workspaceId },
      data: { name: dto.name, description: dto.description, color: dto.color },
    });
  }

  async remove(workspaceId: string, userId: string) {
    const membership = await this.rbac.getMembership(workspaceId, userId);
    if (membership.role !== Role.OWNER) throw new ForbiddenException('Only the owner can delete a workspace');
    await this.prisma.workspace.delete({ where: { id: workspaceId } });
    return { ok: true };
  }

  async listMembers(workspaceId: string, userId: string) {
    await this.rbac.getMembership(workspaceId, userId);
    return this.prisma.membership.findMany({
      where: { workspaceId },
      include: { user: { select: { id: true, email: true, name: true, avatarUrl: true, lastSeenAt: true } } },
      orderBy: { createdAt: 'asc' },
    });
  }

  async listInvitations(workspaceId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'members:invite');
    return this.prisma.invitation.findMany({
      where: { workspaceId },
      select: { id: true, email: true, role: true, acceptedAt: true, expiresAt: true, createdAt: true },
      orderBy: { createdAt: 'desc' },
    });
  }

  async invite(workspaceId: string, userId: string, email: string, role: Role) {
    await this.rbac.assert(workspaceId, userId, 'members:invite');
    const targetEmail = email.toLowerCase();
    const workspace = await this.prisma.workspace.findUnique({ where: { id: workspaceId } });
    if (!workspace) throw new NotFoundException('Workspace not found');
    const existingUser = await this.prisma.user.findUnique({ where: { email: targetEmail } });
    if (existingUser) {
      const existing = await this.prisma.membership.findUnique({
        where: { workspaceId_userId: { workspaceId, userId: existingUser.id } },
      });
      if (existing) throw new BadRequestException('That user is already a member of this workspace');
    }
    await this.billing.assertWithinLimit(workspaceId, 'members');
    const raw = randomBytes(32).toString('hex');
    const invitation = await this.prisma.invitation.upsert({
      where: { workspaceId_email: { workspaceId, email: targetEmail } },
      create: {
        workspaceId, email: targetEmail, role, tokenHash: hashToken(raw), invitedById: userId,
        expiresAt: new Date(Date.now() + 7 * 86400_000),
      },
      update: { role, tokenHash: hashToken(raw), invitedById: userId, expiresAt: new Date(Date.now() + 7 * 86400_000), acceptedAt: null },
    });
    const inviter = await this.prisma.user.findUnique({ where: { id: userId } });
    const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
    void this.mailer.sendInvitation(targetEmail, workspace.name, `${webUrl}/invitations/accept?token=${raw}`, inviter?.name ?? 'A teammate');
    if (existingUser) {
      await this.notifications.notify({
        userId: existingUser.id, workspaceId, type: 'INVITATION',
        title: `Invitation to ${workspace.name}`, body: `${inviter?.name ?? 'A teammate'} invited you to join ${workspace.name}.`,
        link: `/invitations/accept?token=${raw}`,
      });
    }
    const invitationView = { id: invitation.id, email: invitation.email, role: invitation.role };
    // The raw token is only ever returned outside production (local dev convenience).
    // In production the invitee receives it exclusively via email.
    if (this.config.get<string>('NODE_ENV') === 'production') {
      return { invitation: invitationView };
    }
    return { invitation: invitationView, devToken: raw };
  }

  async acceptInvitation(rawToken: string, userId: string) {
    const invitation = await this.prisma.invitation.findUnique({ where: { tokenHash: hashToken(rawToken) } });
    if (!invitation || invitation.acceptedAt || invitation.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired invitation');
    }
    const user = await this.prisma.user.findUnique({ where: { id: userId } });
    if (!user || user.email.toLowerCase() !== invitation.email.toLowerCase()) {
      throw new ForbiddenException('This invitation was issued to a different email address');
    }
    await this.billing.assertWithinLimit(invitation.workspaceId, 'members');
    const membership = await this.prisma.$transaction(async (tx) => {
      await tx.invitation.update({ where: { id: invitation.id }, data: { acceptedAt: new Date() } });
      return tx.membership.upsert({
        where: { workspaceId_userId: { workspaceId: invitation.workspaceId, userId } },
        create: { workspaceId: invitation.workspaceId, userId, role: invitation.role },
        update: { role: invitation.role },
      });
    });
    return { ok: true, workspaceId: invitation.workspaceId, role: membership.role };
  }

  async updateMemberRole(workspaceId: string, actorId: string, memberId: string, role: Role) {
    await this.rbac.assert(workspaceId, actorId, 'members:manage');
    const target = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: memberId } },
    });
    if (!target) throw new NotFoundException('Member not found');
    if (target.role === Role.OWNER) throw new BadRequestException('The workspace owner role cannot be changed');
    if (role === Role.OWNER) throw new BadRequestException('Ownership transfer is not supported via role change');
    const updated = await this.prisma.membership.update({
      where: { id: target.id }, data: { role },
      include: { user: { select: { id: true, email: true, name: true } } },
    });
    await this.prisma.activityLog.create({
      data: { workspaceId, actorId, action: 'member.role_changed', entityType: 'member', entityId: memberId, metadata: JSON.stringify({ role }) },
    });
    return updated;
  }

  async removeMember(workspaceId: string, actorId: string, memberId: string) {
    await this.rbac.assert(workspaceId, actorId, 'members:remove');
    const target = await this.prisma.membership.findUnique({
      where: { workspaceId_userId: { workspaceId, userId: memberId } },
    });
    if (!target) throw new NotFoundException('Member not found');
    if (target.role === Role.OWNER) throw new BadRequestException('The workspace owner cannot be removed');
    if (actorId === memberId) throw new BadRequestException('You cannot remove yourself; leave the workspace instead');
    await this.prisma.$transaction(async (tx) => {
      await tx.membership.delete({ where: { id: target.id } });
      await tx.taskAssignee.deleteMany({ where: { userId: memberId, task: { workspaceId } } });
    });
    return { ok: true };
  }

  async cancelInvitation(workspaceId: string, userId: string, invitationId: string) {
    await this.rbac.assert(workspaceId, userId, 'members:invite');
    const r = await this.prisma.invitation.deleteMany({ where: { id: invitationId, workspaceId } });
    if (r.count === 0) throw new NotFoundException('Invitation not found');
    return { ok: true };
  }

  async leave(workspaceId: string, userId: string) {
    const membership = await this.rbac.getMembership(workspaceId, userId);
    if (membership.role === Role.OWNER) throw new BadRequestException('The owner must transfer ownership or delete the workspace');
    // Mirror removeMember: clear this workspace's task assignments too, so a
    // later re-join doesn't resurrect stale assignments.
    await this.prisma.$transaction(async (tx) => {
      await tx.membership.delete({ where: { id: membership.id } });
      await tx.taskAssignee.deleteMany({ where: { userId, task: { workspaceId } } });
    });
    return { ok: true };
  }
}
