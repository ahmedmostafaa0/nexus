import { Controller, Get, Param, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { pageArgs, paginate } from '../../common/pagination';

const taskCardInclude = {
  assignees: { include: { user: { select: { id: true, name: true, avatarUrl: true } } } },
  labels: { include: { label: true } },
  _count: { select: { subtasks: true, comments: true } },
};

@ApiTags('insights')
@ApiBearerAuth()
@Controller()
export class InsightsController {
  constructor(private readonly prisma: PrismaService, private readonly rbac: RbacService) {}

  /** Personal/workspace dashboard computed from real data. */
  @Get('workspaces/:workspaceId/dashboard')
  async dashboard(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string) {
    await this.rbac.getMembership(ws, u.id);
    const now = new Date();
    const in30d = new Date(Date.now() - 30 * 86400_000);
    const [totalProjects, activeProjects, completedTasks, overdueTasks, myTasks, upcoming, byStatus, workload, recentActivity, trendRaw] =
      await Promise.all([
        this.prisma.project.count({ where: { workspaceId: ws, archivedAt: null } }),
        this.prisma.project.count({ where: { workspaceId: ws, archivedAt: null, status: 'ACTIVE' } }),
        this.prisma.task.count({ where: { workspaceId: ws, status: 'DONE', archivedAt: null } }),
        this.prisma.task.count({ where: { workspaceId: ws, archivedAt: null, status: { not: 'DONE' }, dueDate: { lt: now } } }),
        this.prisma.task.count({ where: { workspaceId: ws, archivedAt: null, assignees: { some: { userId: u.id } }, status: { not: 'DONE' } } }),
        this.prisma.task.findMany({
          where: { workspaceId: ws, archivedAt: null, status: { not: 'DONE' }, dueDate: { gte: now } },
          orderBy: { dueDate: 'asc' }, take: 8, include: taskCardInclude,
        }),
        this.prisma.task.groupBy({ by: ['status'], where: { workspaceId: ws, archivedAt: null }, _count: { _all: true } }),
        this.prisma.taskAssignee.groupBy({
          by: ['userId'], where: { task: { workspaceId: ws, archivedAt: null, status: { not: 'DONE' } } }, _count: { _all: true },
        }),
        this.prisma.activityLog.findMany({
          where: { workspaceId: ws }, orderBy: { createdAt: 'desc' }, take: 15,
          include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
        }),
        this.prisma.activityLog.findMany({
          where: { workspaceId: ws, action: 'task.created', createdAt: { gte: in30d } },
          select: { createdAt: true },
        }),
      ]);

    const workloadUsers = workload.length
      ? await this.prisma.user.findMany({
          where: { id: { in: workload.map((w) => w.userId) } },
          select: { id: true, name: true, avatarUrl: true },
        })
      : [];
    const nameById = new Map(workloadUsers.map((x) => [x.id, x]));

    // Completion trend: tasks completed per day for the last 14 days.
    const completedLast14 = await this.prisma.task.findMany({
      where: { workspaceId: ws, status: 'DONE', completedAt: { gte: new Date(Date.now() - 14 * 86400_000) } },
      select: { completedAt: true },
    });
    const trend: { date: string; completed: number }[] = [];
    for (let i = 13; i >= 0; i--) {
      const d = new Date(Date.now() - i * 86400_000);
      const key = d.toISOString().slice(0, 10);
      trend.push({ date: key, completed: completedLast14.filter((t) => t.completedAt?.toISOString().slice(0, 10) === key).length });
    }

    const createdByDay = new Map<string, number>();
    for (const a of trendRaw) {
      const k = a.createdAt.toISOString().slice(0, 10);
      createdByDay.set(k, (createdByDay.get(k) ?? 0) + 1);
    }

    return {
      stats: { totalProjects, activeProjects, completedTasks, overdueTasks, myOpenTasks: myTasks },
      byStatus: byStatus.map((b) => ({ status: b.status, count: b._count._all })),
      upcomingDeadlines: upcoming.map((t) => ({
        ...t,
        assignees: t.assignees.map((a) => a.user),
        labels: t.labels.map((l) => l.label),
      })),
      workload: workload.map((w) => ({
        user: nameById.get(w.userId) ?? { id: w.userId, name: 'Unknown' },
        openTasks: w._count._all,
      })).sort((a, b) => b.openTasks - a.openTasks).slice(0, 8),
      recentActivity,
      completionTrend: trend,
      createdTrend: [...createdByDay.entries()].sort().map(([date, count]) => ({ date, count })),
    };
  }

  @Get('workspaces/:workspaceId/activity')
  async activity(
    @CurrentUser() u: AuthUser, @Param('workspaceId') ws: string,
    @Query('page') page?: string, @Query('limit') limit?: string, @Query('projectId') projectId?: string,
  ) {
    await this.rbac.getMembership(ws, u.id);
    const args = pageArgs({ page: page ? Number(page) : 1, limit: limit ? Number(limit) : 20 });
    const where = { workspaceId: ws, ...(projectId ? { projectId } : {}) };
    const [items, total] = await Promise.all([
      this.prisma.activityLog.findMany({
        where, orderBy: { createdAt: 'desc' }, skip: args.skip, take: args.take,
        include: { actor: { select: { id: true, name: true, avatarUrl: true } } },
      }),
      this.prisma.activityLog.count({ where }),
    ]);
    return paginate(items, total, args);
  }

  /** Unified search across projects, tasks, members, comments — tenant-scoped. */
  @Get('workspaces/:workspaceId/search')
  async search(@CurrentUser() u: AuthUser, @Param('workspaceId') ws: string, @Query('q') q = '') {
    await this.rbac.getMembership(ws, u.id);
    const term = q.trim();
    if (term.length < 2) return { projects: [], tasks: [], members: [], comments: [] };
    const [projects, tasks, members, comments] = await Promise.all([
      this.prisma.project.findMany({
        where: { workspaceId: ws, archivedAt: null, name: { contains: term } }, take: 8,
      }),
      this.prisma.task.findMany({
        where: { workspaceId: ws, archivedAt: null, title: { contains: term } },
        orderBy: { updatedAt: 'desc' }, take: 10, include: taskCardInclude,
      }),
      this.prisma.membership.findMany({
        where: { workspaceId: ws },
        include: { user: { select: { id: true, name: true, email: true, avatarUrl: true } } },
        take: 50,
      }),
      this.prisma.comment.findMany({
        where: { body: { contains: term }, task: { workspaceId: ws } },
        orderBy: { createdAt: 'desc' }, take: 8,
        include: { author: { select: { id: true, name: true } }, task: { select: { id: true, title: true, projectId: true } } },
      }),
    ]);
    return {
      projects,
      tasks: tasks.map((t) => ({ ...t, assignees: t.assignees.map((a) => a.user), labels: t.labels.map((l) => l.label) })),
      members: members
        .filter((m) => m.user.name.toLowerCase().includes(term.toLowerCase()) || m.user.email.toLowerCase().includes(term.toLowerCase()))
        .map((m) => ({ ...m.user, role: m.role }))
        .slice(0, 8),
      comments,
    };
  }
}
