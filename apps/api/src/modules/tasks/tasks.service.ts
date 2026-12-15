import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Prisma, TaskPriority, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { StorageService } from '../../common/services/storage.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { pageArgs, paginate } from '../../common/pagination';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import {
  CreateCommentDto, CreateLabelDto, CreateTaskDto, MoveTaskDto, UpdateTaskDto,
} from './tasks.dto';

const taskInclude = {
  assignees: { include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } } },
  labels: { include: { label: true } },
  subtasks: { orderBy: { position: 'asc' as const } },
  dependencies: { include: { dependsOn: { select: { id: true, title: true, status: true } } } },
  _count: { select: { comments: true, attachments: true } },
};

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
    // CommonModule is @Global, so StorageService injects without a module import.
    private readonly storage: StorageService,
  ) {}

  private async assertProject(workspaceId: string, projectId: string) {
    const project = await this.prisma.project.findFirst({ where: { id: projectId, workspaceId } });
    if (!project) throw new NotFoundException('Project not found');
    return project;
  }

  private async assertTask(workspaceId: string, taskId: string) {
    const task = await this.prisma.task.findFirst({ where: { id: taskId, workspaceId } });
    if (!task) throw new NotFoundException('Task not found');
    return task;
  }

  private async validateAssignees(workspaceId: string, assigneeIds?: string[]) {
    if (!assigneeIds?.length) return;
    const members = await this.prisma.membership.findMany({
      where: { workspaceId, userId: { in: assigneeIds } }, select: { userId: true },
    });
    if (members.length !== new Set(assigneeIds).size) {
      throw new BadRequestException('One or more assignees are not workspace members');
    }
  }

  private async validateLabels(workspaceId: string, labelIds?: string[]) {
    if (!labelIds?.length) return;
    const labels = await this.prisma.label.findMany({
      where: { workspaceId, id: { in: labelIds } }, select: { id: true },
    });
    if (labels.length !== new Set(labelIds).size) {
      throw new BadRequestException('One or more labels do not exist in this workspace');
    }
  }

  private async validateDependencies(workspaceId: string, dependsOnIds?: string[]) {
    if (!dependsOnIds?.length) return;
    const tasks = await this.prisma.task.findMany({
      where: { workspaceId, id: { in: dependsOnIds } }, select: { id: true },
    });
    if (tasks.length !== new Set(dependsOnIds).size) {
      throw new BadRequestException('One or more dependency tasks do not exist in this workspace');
    }
  }

  private async log(workspaceId: string, actorId: string, action: string, task: { id: string; projectId: string }, meta?: object) {
    await this.prisma.activityLog.create({
      data: {
        workspaceId, actorId, action, entityType: 'task', entityId: task.id,
        taskId: task.id, projectId: task.projectId, metadata: meta ? JSON.stringify(meta) : null,
      },
    });
  }

  /**
   * Flatten join rows (`assignees[].user`, `labels[].label`) into the API
   * shape the web client consumes. Inferred from the Prisma payload type —
   * no unsafe casts at call sites.
   */
  private shape<T extends { assignees?: { user: unknown }[]; labels?: { label: unknown }[] }>(task: T) {
    const { assignees, labels, ...rest } = task;
    return {
      ...rest,
      assignees: (assignees ?? []).map((a) => a.user),
      labels: (labels ?? []).map((l) => l.label),
    };
  }

  async create(workspaceId: string, projectId: string, userId: string, dto: CreateTaskDto) {
    await this.rbac.assert(workspaceId, userId, 'task:create');
    await this.assertProject(workspaceId, projectId);
    await this.validateAssignees(workspaceId, dto.assigneeIds);
    await this.validateLabels(workspaceId, dto.labelIds);
    await this.validateDependencies(workspaceId, dto.dependsOnIds);
    const last = await this.prisma.task.findFirst({
      where: { projectId, status: dto.status ?? 'TODO', archivedAt: null }, orderBy: { position: 'desc' }, select: { position: true },
    });
    const task = await this.prisma.task.create({
      data: {
        projectId, workspaceId, title: dto.title, description: dto.description ?? null,
        status: dto.status ?? 'TODO', priority: dto.priority ?? 'MEDIUM',
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        startDate: dto.startDate ? new Date(dto.startDate) : null,
        position: (last?.position ?? 0) + 1000,
        createdById: userId,
        assignees: dto.assigneeIds?.length ? { create: dto.assigneeIds.map((id) => ({ userId: id })) } : undefined,
        labels: dto.labelIds?.length ? { create: dto.labelIds.map((labelId) => ({ labelId })) } : undefined,
        dependencies: dto.dependsOnIds?.length
          ? { create: dto.dependsOnIds.map((dependsOnId) => ({ dependsOnId })) } : undefined,
      },
      include: taskInclude,
    });
    await this.log(workspaceId, userId, 'task.created', task);
    const shaped = this.shape(task);
    this.realtime.emitToWorkspace(workspaceId, 'task:created', shaped);
    if (dto.assigneeIds?.length) {
      await this.notifications.notifyMany(dto.assigneeIds.filter((id) => id !== userId), {
        workspaceId, type: 'TASK_ASSIGNED', title: `Assigned to "${dto.title}"`,
        link: `/projects/${projectId}?task=${task.id}`,
      });
    }
    return shaped;
  }

  async list(workspaceId: string, projectId: string, userId: string, query: {
    page?: number; limit?: number; status?: string; priority?: string; assigneeId?: string;
    labelId?: string; search?: string; mine?: boolean; createdByMe?: boolean; overdue?: boolean; archived?: boolean;
    dueBefore?: string; dueAfter?: string;
  }) {
    if (projectId) await this.assertProject(workspaceId, projectId);
    await this.rbac.getMembership(workspaceId, userId);
    const args = pageArgs(query);
    const where: Prisma.TaskWhereInput = {
      workspaceId,
      ...(projectId ? { projectId } : {}),
      archivedAt: query.archived ? { not: null } : null,
      ...(query.status ? { status: query.status as TaskStatus } : {}),
      ...(query.priority ? { priority: query.priority as TaskPriority } : {}),
      ...(query.mine || query.assigneeId ? { assignees: { some: { userId: query.assigneeId ?? userId } } } : {}),
      ...(query.createdByMe ? { createdById: userId } : {}),
      ...(query.labelId ? { labels: { some: { labelId: query.labelId } } } : {}),
      ...(query.search ? { title: { contains: query.search } } : {}),
      ...(query.overdue ? { dueDate: { lt: new Date() }, status: { not: 'DONE' } } : {}),
      ...(query.dueBefore || query.dueAfter ? {
        dueDate: {
          ...(query.dueBefore ? { lte: new Date(query.dueBefore) } : {}),
          ...(query.dueAfter ? { gte: new Date(query.dueAfter) } : {}),
        },
      } : {}),
    };
    const [items, total] = await Promise.all([
      this.prisma.task.findMany({ where, orderBy: [{ status: 'asc' }, { position: 'asc' }], skip: args.skip, take: args.take, include: taskInclude }),
      this.prisma.task.count({ where }),
    ]);
    const result = paginate(items.map((t) => this.shape(t)), total, args);
    return result;
  }

  async getOne(workspaceId: string, taskId: string, userId: string) {
    if (!workspaceId) throw new BadRequestException('workspaceId query parameter is required');
    await this.rbac.getMembership(workspaceId, userId);
    await this.assertTask(workspaceId, taskId);
    const task = await this.prisma.task.findUnique({
      where: { id: taskId },
      include: {
        ...taskInclude,
        comments: {
          orderBy: { createdAt: 'asc' },
          include: { author: { select: { id: true, name: true, avatarUrl: true } } },
        },
        attachments: { orderBy: { createdAt: 'desc' }, include: { uploadedBy: { select: { id: true, name: true } } } },
        activities: { orderBy: { createdAt: 'desc' }, take: 50, include: { actor: { select: { id: true, name: true } } } },
      },
    });
    if (!task) throw new NotFoundException('Task not found');
    return this.shape(task);
  }

  async update(workspaceId: string, taskId: string, userId: string, dto: UpdateTaskDto) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    const existing = await this.assertTask(workspaceId, taskId);
    await this.validateAssignees(workspaceId, dto.assigneeIds);
    await this.validateLabels(workspaceId, dto.labelIds);
    const completedAt = dto.status === 'DONE' ? (existing.status === 'DONE' ? existing.completedAt : new Date())
      : dto.status ? null : undefined;

    const task = await this.prisma.$transaction(async (tx) => {
      if (dto.assigneeIds) {
        await tx.taskAssignee.deleteMany({ where: { taskId } });
        if (dto.assigneeIds.length) {
          await tx.taskAssignee.createMany({ data: dto.assigneeIds.map((id) => ({ taskId, userId: id })) });
        }
      }
      if (dto.labelIds) {
        await tx.taskLabel.deleteMany({ where: { taskId } });
        if (dto.labelIds.length) {
          await tx.taskLabel.createMany({ data: dto.labelIds.map((labelId) => ({ taskId, labelId })) });
        }
      }
      return tx.task.update({
        where: { id: taskId },
        data: {
          title: dto.title, description: dto.description, status: dto.status, priority: dto.priority,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
          startDate: dto.startDate ? new Date(dto.startDate) : undefined,
          position: dto.position, completedAt,
        },
        include: taskInclude,
      });
    });
    await this.log(workspaceId, userId, 'task.updated', task, {
      status: dto.status, priority: dto.priority,
    });
    const shaped = this.shape(task);
    this.realtime.emitToWorkspace(workspaceId, 'task:updated', shaped);
    return shaped;
  }

  async move(workspaceId: string, taskId: string, userId: string, dto: MoveTaskDto) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    await this.assertTask(workspaceId, taskId);
    const task = await this.prisma.task.update({
      where: { id: taskId },
      data: {
        status: dto.status,
        position: dto.position,
        completedAt: dto.status === 'DONE' ? new Date() : null,
      },
      include: taskInclude,
    });
    await this.log(workspaceId, userId, 'task.moved', task, { status: dto.status });
    const shaped = this.shape(task);
    this.realtime.emitToWorkspace(workspaceId, 'task:updated', shaped);
    return shaped;
  }

  async duplicate(workspaceId: string, taskId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:create');
    const orig = await this.assertTask(workspaceId, taskId);
    // Append at the end of the TODO column (same rule as create) instead of
    // reusing the original's position, which would collide with its neighbours.
    const last = await this.prisma.task.findFirst({
      where: { projectId: orig.projectId, status: 'TODO', archivedAt: null }, orderBy: { position: 'desc' }, select: { position: true },
    });
    const copy = await this.prisma.task.create({
      data: {
        projectId: orig.projectId, workspaceId, title: `${orig.title} (copy)`, description: orig.description,
        status: 'TODO', priority: orig.priority, dueDate: orig.dueDate, startDate: orig.startDate,
        position: (last?.position ?? 0) + 1000, createdById: userId,
        assignees: { create: (await this.prisma.taskAssignee.findMany({ where: { taskId } })).map((a) => ({ userId: a.userId })) },
        subtasks: {
          create: (await this.prisma.subtask.findMany({ where: { taskId }, orderBy: { position: 'asc' } }))
            .map((s) => ({ title: s.title, position: s.position })),
        },
        labels: { create: (await this.prisma.taskLabel.findMany({ where: { taskId } })).map((l) => ({ labelId: l.labelId })) },
      },
      include: taskInclude,
    });
    await this.log(workspaceId, userId, 'task.duplicated', copy);
    const shaped = this.shape(copy);
    this.realtime.emitToWorkspace(workspaceId, 'task:created', shaped);
    return shaped;
  }

  async archive(workspaceId: string, taskId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:archive');
    await this.assertTask(workspaceId, taskId);
    const task = await this.prisma.task.update({ where: { id: taskId }, data: { archivedAt: new Date() }, include: taskInclude });
    await this.log(workspaceId, userId, 'task.archived', task);
    const shaped = this.shape(task);
    this.realtime.emitToWorkspace(workspaceId, 'task:updated', shaped);
    return shaped;
  }

  async restore(workspaceId: string, taskId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    await this.assertTask(workspaceId, taskId);
    const task = await this.prisma.task.update({ where: { id: taskId }, data: { archivedAt: null }, include: taskInclude });
    const shaped = this.shape(task);
    this.realtime.emitToWorkspace(workspaceId, 'task:updated', shaped);
    return shaped;
  }

  async remove(workspaceId: string, taskId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:delete');
    await this.assertTask(workspaceId, taskId);
    // Attachment rows cascade with the task, but their blobs need explicit
    // storage cleanup (mirrors project deletion) — otherwise files leak in
    // Cloudinary/local storage forever.
    const attachments = await this.prisma.attachment.findMany({
      where: { taskId }, select: { storageKey: true },
    });
    await this.prisma.task.delete({ where: { id: taskId } });
    for (const { storageKey } of attachments) {
      try {
        await this.storage.delete(storageKey);
      } catch (err) {
        this.logger.warn(`Failed to delete stored file for deleted task ${taskId}: ${(err as Error).message}`);
      }
    }
    this.realtime.emitToWorkspace(workspaceId, 'task:deleted', { id: taskId, workspaceId });
    return { ok: true };
  }

  // ---- Subtasks ----
  async addSubtask(workspaceId: string, taskId: string, userId: string, title: string) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    await this.assertTask(workspaceId, taskId);
    const last = await this.prisma.subtask.findFirst({ where: { taskId }, orderBy: { position: 'desc' } });
    return this.prisma.subtask.create({ data: { taskId, title, position: (last?.position ?? 0) + 1 } });
  }

  async updateSubtask(workspaceId: string, taskId: string, subtaskId: string, userId: string, data: { title?: string; done?: boolean }) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    await this.assertTask(workspaceId, taskId);
    const sub = await this.prisma.subtask.findFirst({ where: { id: subtaskId, taskId } });
    if (!sub) throw new NotFoundException('Subtask not found');
    return this.prisma.subtask.update({ where: { id: subtaskId }, data });
  }

  async removeSubtask(workspaceId: string, taskId: string, subtaskId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    await this.assertTask(workspaceId, taskId);
    await this.prisma.subtask.deleteMany({ where: { id: subtaskId, taskId } });
    return { ok: true };
  }

  // ---- Dependencies ----
  async addDependency(workspaceId: string, taskId: string, userId: string, dependsOnId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    await this.assertTask(workspaceId, taskId);
    await this.assertTask(workspaceId, dependsOnId);
    if (taskId === dependsOnId) throw new BadRequestException('A task cannot depend on itself');
    return this.prisma.taskDependency.upsert({
      where: { taskId_dependsOnId: { taskId, dependsOnId } },
      create: { taskId, dependsOnId }, update: {},
    });
  }

  async removeDependency(workspaceId: string, taskId: string, userId: string, dependsOnId: string) {
    await this.rbac.assert(workspaceId, userId, 'task:update');
    // Tenant check first: without it, a member could delete dependency rows
    // belonging to another workspace by guessing task ids.
    await this.assertTask(workspaceId, taskId);
    await this.prisma.taskDependency.deleteMany({ where: { taskId, dependsOnId } });
    return { ok: true };
  }

  // ---- Comments ----
  async listComments(workspaceId: string, taskId: string, userId: string) {
    await this.rbac.getMembership(workspaceId, userId);
    await this.assertTask(workspaceId, taskId);
    return this.prisma.comment.findMany({
      where: { taskId }, orderBy: { createdAt: 'asc' },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    });
  }

  async addComment(workspaceId: string, taskId: string, userId: string, dto: CreateCommentDto) {
    await this.rbac.assert(workspaceId, userId, 'comment:create');
    const task = await this.assertTask(workspaceId, taskId);
    const comment = await this.prisma.comment.create({
      data: { taskId, authorId: userId, body: dto.body, parentId: dto.parentId ?? null },
      include: { author: { select: { id: true, name: true, avatarUrl: true } } },
    });
    await this.log(workspaceId, userId, 'comment.created', task);
    this.realtime.emitToWorkspace(workspaceId, 'comment:created', { taskId, comment });
    // Notify assignees + @mentions (by name match against workspace members).
    const assignees = await this.prisma.taskAssignee.findMany({ where: { taskId }, select: { userId: true } });
    const recipients = new Set(assignees.map((a) => a.userId));
    recipients.delete(userId);
    const mentionRegex = /@([A-Za-z0-9 _-]+)/g;
    let m: RegExpExecArray | null;
    const mentionedNames: string[] = [];
    while ((m = mentionRegex.exec(dto.body)) !== null) mentionedNames.push(m[1].trim().toLowerCase());
    if (mentionedNames.length) {
      const members = await this.prisma.membership.findMany({
        where: { workspaceId }, include: { user: { select: { id: true, name: true } } },
      });
      for (const mem of members) {
        if (mentionedNames.some((n) => mem.user.name.toLowerCase().includes(n) || n.includes(mem.user.name.toLowerCase()))) {
          recipients.add(mem.user.id);
        }
      }
      recipients.delete(userId);
    }
    await this.notifications.notifyMany([...recipients], {
      workspaceId, type: mentionedNames.length ? 'MENTION' : 'COMMENT',
      title: `New comment on "${task.title}"`, body: dto.body.slice(0, 160),
      link: `/projects/${task.projectId}?task=${task.id}`,
    });
    return comment;
  }

  async removeComment(workspaceId: string, taskId: string, commentId: string, userId: string) {
    const membership = await this.rbac.getMembership(workspaceId, userId);
    await this.assertTask(workspaceId, taskId);
    const comment = await this.prisma.comment.findFirst({ where: { id: commentId, taskId } });
    if (!comment) throw new NotFoundException('Comment not found');
    const isAuthor = comment.authorId === userId;
    const canModerate = ['MANAGER', 'ADMIN', 'OWNER'].includes(membership.role);
    if (!isAuthor && !canModerate) throw new BadRequestException('You can only delete your own comments');
    await this.prisma.comment.delete({ where: { id: commentId } });
    this.realtime.emitToWorkspace(workspaceId, 'comment:deleted', { taskId, commentId });
    return { ok: true };
  }

  // ---- Labels ----
  async listLabels(workspaceId: string, userId: string) {
    await this.rbac.getMembership(workspaceId, userId);
    return this.prisma.label.findMany({ where: { workspaceId }, orderBy: { name: 'asc' } });
  }

  async createLabel(workspaceId: string, userId: string, dto: CreateLabelDto) {
    await this.rbac.assert(workspaceId, userId, 'label:manage');
    return this.prisma.label.create({ data: { workspaceId, name: dto.name, color: dto.color ?? '#6366f1' } });
  }

  async removeLabel(workspaceId: string, labelId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'label:manage');
    await this.prisma.label.deleteMany({ where: { id: labelId, workspaceId } });
    return { ok: true };
  }
}
