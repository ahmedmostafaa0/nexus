import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Cron, CronExpression } from '@nestjs/schedule';
import { NotificationType, TaskStatus } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { NotificationsService } from './notifications.service';

const HORIZON_MS = 24 * 3600_000; // remind when due within the next 24h
const DEDUPE_MS = 20 * 3600_000; // at most one DUE_DATE reminder per assignee/task per 20h

/**
 * Due-date reminder job.
 *
 * Scans for open, non-archived tasks due within the next 24 hours and sends
 * each assignee a DUE_DATE notification (in-app + email per user preferences,
 * via NotificationsService). De-duplication: skips assignees who already have
 * a DUE_DATE notification for the same task link created within DEDUPE_MS.
 *
 * Runs in-process on a cron (single API instance). Disable with
 * DUE_REMINDERS_ENABLED=false. For multi-instance deployments, run this scan
 * from one instance only or move it to a queue worker — the de-dupe window
 * keeps duplicate reminders bounded but not impossible under concurrency.
 */
@Injectable()
export class DueDateSchedulerService {
  private readonly logger = new Logger(DueDateSchedulerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly notifications: NotificationsService,
    private readonly config: ConfigService,
  ) {}

  private get enabled(): boolean {
    return this.config.get<string>('DUE_REMINDERS_ENABLED') !== 'false';
  }

  @Cron(CronExpression.EVERY_10_MINUTES, { name: 'due-date-reminders' })
  async handleCron(): Promise<void> {
    if (!this.enabled) return;
    try {
      const sent = await this.scan();
      if (sent > 0) this.logger.log(`Due-date scan sent ${sent} reminder(s)`);
    } catch (err) {
      this.logger.error(`Due-date scan failed: ${(err as Error).message}`);
    }
  }

  /** Testable core scan. Returns the number of reminders sent. */
  async scan(now: Date = new Date()): Promise<number> {
    const horizon = new Date(now.getTime() + HORIZON_MS);
    const tasks = await this.prisma.task.findMany({
      where: {
        dueDate: { gte: now, lte: horizon },
        archivedAt: null,
        status: { not: TaskStatus.DONE },
      },
      include: {
        assignees: { select: { userId: true } },
        project: { select: { name: true } },
      },
    });

    let sent = 0;
    for (const task of tasks) {
      const link = `/projects/${task.projectId}?task=${task.id}`;
      for (const assignee of task.assignees) {
        const recent = await this.prisma.notification.findFirst({
          where: {
            userId: assignee.userId,
            workspaceId: task.workspaceId,
            type: NotificationType.DUE_DATE,
            link,
            createdAt: { gte: new Date(now.getTime() - DEDUPE_MS) },
          },
          select: { id: true },
        });
        if (recent) continue;
        const dueText = task.dueDate ? task.dueDate.toISOString().slice(0, 10) : '';
        await this.notifications.notify({
          userId: assignee.userId,
          workspaceId: task.workspaceId,
          type: NotificationType.DUE_DATE,
          title: `Due soon: ${task.title}`,
          body: `"${task.title}" in ${task.project.name} is due ${dueText}.`,
          link,
        });
        sent += 1;
      }
    }
    return sent;
  }
}
