import { PrismaClient } from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

async function main() {
  // Demo seeding is a local-development convenience only. Refuse in production
  // unless explicitly opted in for a throwaway environment, and even then the
  // password must come from SEED_PASSWORD (never a known default).
  if (process.env.NODE_ENV === 'production' && process.env.ALLOW_DEMO_SEED !== 'true') {
    console.error('Refusing to seed demo data with NODE_ENV=production. Set ALLOW_DEMO_SEED=true only for an explicit throwaway environment.');
    process.exit(1);
  }
  const demoPassword = process.env.SEED_PASSWORD ?? 'password123';
  if (process.env.NODE_ENV === 'production' && demoPassword === 'password123') {
    console.error('Refusing to seed with the default demo password in production. Set SEED_PASSWORD to a strong value.');
    process.exit(1);
  }
  const passwordHash = await bcrypt.hash(demoPassword, 12);

  const demo = await prisma.user.upsert({
    where: { email: 'demo@nexus.app' },
    update: {},
    create: { email: 'demo@nexus.app', name: 'Demo User', passwordHash, emailVerified: true, emailVerifiedAt: new Date() },
  });
  const teammate = await prisma.user.upsert({
    where: { email: 'alex@nexus.app' },
    update: {},
    create: { email: 'alex@nexus.app', name: 'Alex Rivera', passwordHash, emailVerified: true, emailVerifiedAt: new Date() },
  });

  let workspace = await prisma.workspace.findFirst({ where: { slug: 'acme-studio' } });
  if (!workspace) {
    workspace = await prisma.workspace.create({
      data: { name: 'Acme Studio', slug: 'acme-studio', description: 'Demo workspace seeded for local development.', color: '#6366f1', ownerId: demo.id },
    });
    await prisma.membership.createMany({
      data: [
        { workspaceId: workspace.id, userId: demo.id, role: 'OWNER' },
        { workspaceId: workspace.id, userId: teammate.id, role: 'ADMIN' },
      ],
    });
    await prisma.subscription.create({ data: { workspaceId: workspace.id, plan: 'PRO', status: 'active' } });

    const labels = await Promise.all([
      prisma.label.create({ data: { workspaceId: workspace.id, name: 'design', color: '#ec4899' } }),
      prisma.label.create({ data: { workspaceId: workspace.id, name: 'backend', color: '#22c55e' } }),
      prisma.label.create({ data: { workspaceId: workspace.id, name: 'bug', color: '#ef4444' } }),
    ]);

    const project = await prisma.project.create({
      data: {
        workspaceId: workspace.id, name: 'Website Redesign', key: 'WEB', color: '#6366f1',
        description: 'Redesign the marketing site and launch the new landing experience.',
        status: 'ACTIVE', priority: 'HIGH',
        deadline: new Date(Date.now() + 21 * 86400_000), createdById: demo.id,
      },
    });

    const tasks = [
      { title: 'Audit current site analytics', status: 'DONE' as const, priority: 'MEDIUM' as const },
      { title: 'Design new homepage hero', status: 'IN_PROGRESS' as const, priority: 'HIGH' as const },
      { title: 'Build component library', status: 'TODO' as const, priority: 'HIGH' as const },
      { title: 'Write launch announcement', status: 'BACKLOG' as const, priority: 'LOW' as const },
      { title: 'Fix broken contact form', status: 'IN_REVIEW' as const, priority: 'URGENT' as const },
    ];
    for (const [i, t] of tasks.entries()) {
      const task = await prisma.task.create({
        data: {
          projectId: project.id, workspaceId: workspace.id, ...t, position: (i + 1) * 1000,
          createdById: demo.id,
          dueDate: new Date(Date.now() + (i - 1) * 86400_000),
          completedAt: t.status === 'DONE' ? new Date() : null,
          assignees: { create: [{ userId: teammate.id }] },
          labels: { create: [{ labelId: labels[i % labels.length].id }] },
          subtasks: { create: [{ title: 'Draft outline', position: 1 }, { title: 'Review with team', position: 2 }] },
        },
      });
      await prisma.comment.create({
        data: { taskId: task.id, authorId: teammate.id, body: 'Started on this — will share a first draft soon.' },
      });
      await prisma.activityLog.create({
        data: { workspaceId: workspace.id, actorId: demo.id, action: 'task.created', entityType: 'task', entityId: task.id, taskId: task.id, projectId: project.id },
      });
    }
    await prisma.notification.create({
      data: {
        userId: demo.id, workspaceId: workspace.id, type: 'SYSTEM',
        title: 'Welcome to Nexus', body: 'This demo workspace is seeded with sample data. Try dragging tasks on the board.',
      },
    });
  }

  console.log('Seed complete.');
  console.log('  Demo user: demo@nexus.app / password123');
  console.log('  Teammate:  alex@nexus.app / password123');
}

main().then(() => prisma.$disconnect()).catch(async (e) => { console.error(e); await prisma.$disconnect(); process.exit(1); });
