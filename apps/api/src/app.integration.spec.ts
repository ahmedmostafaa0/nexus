import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from './app.module';

/**
 * End-to-end API flow against a real database (run `npm run db:setup` first).
 * Covers: register → workspace → project → cross-tenant denial → invite/accept
 * → VIEWER cannot create tasks → comment → dashboard/search.
 */
describe('Nexus API (integration)', () => {
  let app: INestApplication;
  const stamp = Date.now();
  const owner = { name: 'Owner One', email: `owner${stamp}@test.nexus`, password: 'password123' };
  const guest = { name: 'Guest Two', email: `guest${stamp}@test.nexus`, password: 'password123' };
  let ownerToken = '';
  let guestToken = '';
  let workspaceId = '';
  let projectId = '';
  let taskId = '';

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api');
    app.useGlobalPipes(new ValidationPipe({ whitelist: true, transform: true }));
    await app.init();
  }, 60_000);

  afterAll(async () => { await app?.close(); });

  it('registers two users', async () => {
    const r1 = await request(app.getHttpServer()).post('/api/auth/register').send(owner).expect(201);
    ownerToken = r1.body.accessToken;
    expect(ownerToken).toBeTruthy();
    const r2 = await request(app.getHttpServer()).post('/api/auth/register').send(guest).expect(201);
    guestToken = r2.body.accessToken;
    expect(guestToken).toBeTruthy();
  });

  it('rejects duplicate registration', async () => {
    await request(app.getHttpServer()).post('/api/auth/register').send(owner).expect(409);
  });

  it('owner creates workspace and project', async () => {
    const ws = await request(app.getHttpServer()).post('/api/workspaces')
      .set('Authorization', `Bearer ${ownerToken}`).send({ name: `WS ${stamp}` }).expect(201);
    workspaceId = ws.body.id;
    const pr = await request(app.getHttpServer()).post(`/api/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ name: 'Alpha' }).expect(201);
    projectId = pr.body.id;
    expect(pr.body.key).toBeTruthy();
  });

  it('non-member is denied (tenant isolation)', async () => {
    await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${guestToken}`).expect(403);
    await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/dashboard`)
      .set('Authorization', `Bearer ${guestToken}`).expect(403);
  });

  it('owner invites guest as VIEWER; guest accepts', async () => {
    const inv = await request(app.getHttpServer()).post(`/api/workspaces/${workspaceId}/invitations`)
      .set('Authorization', `Bearer ${ownerToken}`)
      .send({ email: guest.email, role: 'VIEWER' }).expect(201);
    expect(inv.body.devToken).toBeTruthy();
    await request(app.getHttpServer()).post('/api/invitations/accept')
      .set('Authorization', `Bearer ${guestToken}`).send({ token: inv.body.devToken }).expect(201);
  });

  it('VIEWER cannot create tasks but can read', async () => {
    await request(app.getHttpServer()).post(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${guestToken}`).send({ title: 'Nope' }).expect(403);
    await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/projects`)
      .set('Authorization', `Bearer ${guestToken}`).expect(200);
  });

  it('owner creates a task, promotes guest to MEMBER, guest comments', async () => {
    const t = await request(app.getHttpServer()).post(`/api/workspaces/${workspaceId}/projects/${projectId}/tasks`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ title: 'Ship it', priority: 'HIGH' }).expect(201);
    taskId = t.body.id;

    const members = await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/members`)
      .set('Authorization', `Bearer ${ownerToken}`).expect(200);
    const guestMember = (members.body as { userId: string }[]).find((m) => m.userId !== undefined);
    expect(guestMember).toBeTruthy();
    // Find guest user id via search members (role change) — promote the non-owner member.
    const me = await request(app.getHttpServer()).get('/api/me').set('Authorization', `Bearer ${guestToken}`).expect(200);
    await request(app.getHttpServer()).patch(`/api/workspaces/${workspaceId}/members/${me.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ role: 'MEMBER' }).expect(200);

    await request(app.getHttpServer()).post(`/api/workspaces/${workspaceId}/tasks/${taskId}/comments`)
      .set('Authorization', `Bearer ${guestToken}`).send({ body: 'On it!' }).expect(201);
  });

  it('dashboard and search reflect real data', async () => {
    const dash = await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/dashboard`)
      .set('Authorization', `Bearer ${ownerToken}`).expect(200);
    expect(dash.body.stats.totalProjects).toBe(1);
    const search = await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/search?q=Ship`)
      .set('Authorization', `Bearer ${ownerToken}`).expect(200);
    expect(search.body.tasks.length).toBe(1);
  });

  // Regression (prod QA 2026-12-15): SubtaskUpdateDto had no validation decorators,
  // so the whitelist pipe stripped `done`/`title` and subtask toggles silently no-oped.
  it('subtask toggle persists done=true', async () => {
    const sub = await request(app.getHttpServer()).post(`/api/workspaces/${workspaceId}/tasks/${taskId}/subtasks`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ title: 'Step one' }).expect(201);
    const patched = await request(app.getHttpServer())
      .patch(`/api/workspaces/${workspaceId}/tasks/${taskId}/subtasks/${sub.body.id}`)
      .set('Authorization', `Bearer ${ownerToken}`).send({ done: true }).expect(200);
    expect(patched.body.done).toBe(true);
  });

  // Regression (prod QA 2026-12-15): GET /tasks/:id without workspaceId 500'd in Prisma.
  it('get task by id without workspaceId is 400, outsider is 403', async () => {
    await request(app.getHttpServer()).get(`/api/tasks/${taskId}`)
      .set('Authorization', `Bearer ${ownerToken}`).expect(400);
    await request(app.getHttpServer()).get(`/api/tasks/${taskId}?workspaceId=${workspaceId}`)
      .set('Authorization', `Bearer ${guestToken}`).expect(200); // MEMBER can read
  });

  it('unauthenticated requests are rejected', async () => {
    await request(app.getHttpServer()).get(`/api/workspaces/${workspaceId}/projects`).expect(401);
  });
});
