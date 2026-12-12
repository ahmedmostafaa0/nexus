import { ConfigService } from '@nestjs/config';
import { DueDateSchedulerService } from './due-date.scheduler';
import { NotificationsService } from './notifications.service';

function makeService(tasks: unknown[], recentExists: boolean) {
  const notifyCalls: Array<Record<string, unknown>> = [];
  const prisma = {
    task: { findMany: jest.fn().mockResolvedValue(tasks) },
    notification: {
      findFirst: jest.fn().mockResolvedValue(recentExists ? { id: 'n1' } : null),
    },
  };
  const notifications = {
    notify: jest.fn(async (input: Record<string, unknown>) => { notifyCalls.push(input); return { id: 'n2' }; }),
  };
  const config = { get: () => undefined } as unknown as ConfigService;
  const svc = new DueDateSchedulerService(
    prisma as unknown as ConstructorParameters<typeof DueDateSchedulerService>[0],
    notifications as unknown as NotificationsService,
    config,
  );
  return { svc, notifyCalls, prisma };
}

const TASK = {
  id: 'task-1',
  workspaceId: 'ws-1',
  projectId: 'proj-1',
  title: 'Ship release',
  dueDate: new Date('2026-12-13T12:00:00Z'),
  assignees: [{ userId: 'user-1' }, { userId: 'user-2' }],
  project: { name: 'Website Redesign' },
};

describe('DueDateSchedulerService.scan', () => {
  it('notifies each assignee once for tasks due within 24h', async () => {
    const { svc, notifyCalls } = makeService([TASK], false);
    const sent = await svc.scan(new Date('2026-12-12T13:00:00Z'));
    expect(sent).toBe(2);
    expect(notifyCalls).toHaveLength(2);
    expect(notifyCalls[0]).toMatchObject({
      userId: 'user-1', workspaceId: 'ws-1', type: 'DUE_DATE',
      link: '/projects/proj-1?task=task-1',
    });
  });

  it('skips assignees with a recent DUE_DATE reminder (de-dupe)', async () => {
    const { svc, notifyCalls } = makeService([TASK], true);
    const sent = await svc.scan(new Date('2026-12-12T13:00:00Z'));
    expect(sent).toBe(0);
    expect(notifyCalls).toHaveLength(0);
  });

  it('queries only open, non-archived tasks due in the window', async () => {
    const { svc, prisma } = makeService([], false);
    await svc.scan(new Date('2026-12-12T13:00:00Z'));
    const arg = (prisma.task.findMany as jest.Mock).mock.calls[0][0];
    expect(arg.where.archivedAt).toBeNull();
    expect(arg.where.status).toEqual({ not: 'DONE' });
    expect(arg.where.dueDate.gte).toBeInstanceOf(Date);
    expect(arg.where.dueDate.lte.getTime() - arg.where.dueDate.gte.getTime()).toBe(24 * 3600_000);
  });
});
