import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { StorageService } from '../../common/services/storage.service';
import { BillingService } from '../billing/billing.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { CreateProjectDto, UpdateProjectDto } from './projects.dto';

function deriveKey(name: string): string {
  const letters = name.replace(/[^a-zA-Z]/g, '').toUpperCase();
  return (letters.slice(0, 3) || 'PRJ').padEnd(2, 'X');
}

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly billing: BillingService,
    private readonly realtime: RealtimeGateway,
    // CommonModule is @Global, so StorageService is injectable here without
    // importing CommonModule into ProjectsModule.
    private readonly storage: StorageService,
  ) {}

  private withProgress(project: Record<string, unknown> & { tasks: { status: string }[] }) {
    const total = project.tasks.length;
    const done = project.tasks.filter((t) => t.status === 'DONE').length;
    const { tasks: _tasks, ...rest } = project;
    return { ...rest, progress: total ? Math.round((done / total) * 100) : 0, taskCounts: { total, done } };
  }

  async create(workspaceId: string, userId: string, dto: CreateProjectDto) {
    await this.rbac.assert(workspaceId, userId, 'project:create');
    await this.billing.assertWithinLimit(workspaceId, 'projects');
    let key = (dto.key ?? deriveKey(dto.name)).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6) || 'PRJ';
    const existing = await this.prisma.project.findUnique({ where: { workspaceId_key: { workspaceId, key } } });
    if (existing) {
      let n = 2;
      while (await this.prisma.project.findUnique({ where: { workspaceId_key: { workspaceId, key: `${key}${n}` } } })) n++;
      key = `${key}${n}`;
    }
    const project = await this.prisma.project.create({
      data: {
        workspaceId, name: dto.name, description: dto.description ?? null, key,
        color: dto.color ?? '#6366f1', status: dto.status ?? 'ACTIVE', priority: dto.priority ?? 'MEDIUM',
        deadline: dto.deadline ? new Date(dto.deadline) : null,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        createdById: userId,
      },
      include: { tasks: { select: { status: true } } },
    });
    const result = this.withProgress(project as never);
    await this.prisma.activityLog.create({
      data: { workspaceId, actorId: userId, action: 'project.created', entityType: 'project', entityId: project.id, projectId: project.id },
    });
    this.realtime.emitToWorkspace(workspaceId, 'project:created', result);
    return result;
  }

  async list(workspaceId: string, userId: string, opts: { archived?: boolean; search?: string }) {
    await this.rbac.getMembership(workspaceId, userId);
    const where: Prisma.ProjectWhereInput = {
      workspaceId,
      ...(opts.archived ? { archivedAt: { not: null } } : { archivedAt: null }),
      ...(opts.search ? { name: { contains: opts.search } } : {}),
    };
    const projects = await this.prisma.project.findMany({
      where, orderBy: { updatedAt: 'desc' },
      include: { tasks: { select: { status: true } } },
    });
    return projects.map((p) => this.withProgress(p as never));
  }

  async getOne(workspaceId: string, userId: string, projectId: string) {
    await this.rbac.getMembership(workspaceId, userId);
    const project = await this.prisma.project.findFirst({
      where: { id: projectId, workspaceId },
      include: { tasks: { select: { status: true } } },
    });
    if (!project) throw new NotFoundException('Project not found');
    return this.withProgress(project as never);
  }

  async update(workspaceId: string, userId: string, projectId: string, dto: UpdateProjectDto) {
    await this.rbac.assert(workspaceId, userId, 'project:update');
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!existing) throw new NotFoundException('Project not found');
    if ((dto.name !== undefined && !dto.name.trim())) throw new BadRequestException('Project name cannot be empty');
    const project = await this.prisma.project.update({
      where: { id: projectId },
      data: {
        name: dto.name, description: dto.description, color: dto.color, coverUrl: dto.coverUrl,
        status: dto.status, priority: dto.priority,
        deadline: dto.deadline ? new Date(dto.deadline) : undefined,
        startDate: dto.startDate ? new Date(dto.startDate) : undefined,
      },
      include: { tasks: { select: { status: true } } },
    });
    const result = this.withProgress(project as never);
    this.realtime.emitToWorkspace(workspaceId, 'project:updated', result);
    return result;
  }

  async archive(workspaceId: string, userId: string, projectId: string) {
    await this.rbac.assert(workspaceId, userId, 'project:archive');
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!existing) throw new NotFoundException('Project not found');
    const project = await this.prisma.project.update({ where: { id: projectId }, data: { archivedAt: new Date() } });
    this.realtime.emitToWorkspace(workspaceId, 'project:updated', project);
    return project;
  }

  async restore(workspaceId: string, userId: string, projectId: string) {
    await this.rbac.assert(workspaceId, userId, 'project:update');
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!existing) throw new NotFoundException('Project not found');
    const project = await this.prisma.project.update({
      where: { id: projectId },
      data: { archivedAt: null },
      include: { tasks: { select: { status: true } } },
    });
    const result = this.withProgress(project as never);
    this.realtime.emitToWorkspace(workspaceId, 'project:updated', result);
    return result;
  }

  /**
   * Permanent deletion. Prisma relations cascade (tasks and their children,
   * comments, attachments rows, activity rows), but ActivityLog.projectId is
   * a plain column (no FK), so trail rows are removed explicitly. Attachment
   * blobs live in object storage — delete them best-effort after the DB rows
   * are gone; failures are logged (StorageService.delete never throws for
   * cloudinary/local, both are safe) and never block deletion.
   */
  async remove(workspaceId: string, userId: string, projectId: string) {
    await this.rbac.assert(workspaceId, userId, 'project:delete');
    const existing = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!existing) throw new NotFoundException('Project not found');
    const attachments = await this.prisma.attachment.findMany({
      where: { workspaceId, task: { projectId } },
      select: { storageKey: true },
    });
    await this.prisma.$transaction([
      this.prisma.activityLog.deleteMany({ where: { workspaceId, projectId } }),
      this.prisma.project.delete({ where: { id: projectId } }),
    ]);
    for (const { storageKey } of attachments) {
      try {
        await this.storage.delete(storageKey);
      } catch (err) {
        this.logger.warn(`Failed to delete stored file for deleted project ${projectId}: ${(err as Error).message}`);
      }
    }
    this.realtime.emitToWorkspace(workspaceId, 'project:deleted', { id: projectId });
    return { ok: true };
  }
}
