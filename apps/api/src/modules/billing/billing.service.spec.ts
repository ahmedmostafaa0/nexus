import { Test } from '@nestjs/testing';
import { BillingService, PLANS } from './billing.service';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { ConfigService } from '@nestjs/config';

const mockConstructEvent = jest.fn();

jest.mock('stripe', () => ({
  __esModule: true,
  default: jest.fn(() => ({
    webhooks: { constructEvent: mockConstructEvent },
    checkout: { sessions: { create: jest.fn().mockResolvedValue({ url: 'https://checkout.stripe.test/s', id: 'cs_test_1' }) } },
    billingPortal: { sessions: { create: jest.fn().mockResolvedValue({ url: 'https://billing.stripe.test/p' }) } },
  })),
}));

const TEST_CONFIG: Record<string, string> = {
  STRIPE_SECRET_KEY: 'sk_test_mock',
  STRIPE_WEBHOOK_SECRET: 'whsec_mock',
  STRIPE_PRICE_PRO: 'price_pro',
  STRIPE_PRICE_BUSINESS: 'price_biz',
  WEB_URL: 'https://app.example.com',
};

async function buildService() {
  const prisma = {
    webhookEvent: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({}) },
    subscription: {
      upsert: jest.fn().mockResolvedValue({}),
      findUnique: jest.fn().mockResolvedValue(null),
      findFirst: jest.fn().mockResolvedValue(null),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
  };
  const moduleRef = await Test.createTestingModule({
    providers: [
      BillingService,
      { provide: PrismaService, useValue: prisma },
      { provide: RbacService, useValue: { assert: jest.fn().mockResolvedValue(undefined), getMembership: jest.fn() } },
      { provide: ConfigService, useValue: { get: jest.fn((k: string) => TEST_CONFIG[k]) } },
    ],
  }).compile();
  return { svc: moduleRef.get(BillingService), prisma };
}

describe('BillingService plans', () => {
  it('free plan has finite, restrictive limits', () => {
    expect(PLANS.FREE.limits.maxMembers).toBeGreaterThan(0);
    expect(PLANS.FREE.limits.maxProjects).toBeGreaterThan(0);
    expect(PLANS.PRO.limits.maxMembers).toBeGreaterThan(PLANS.FREE.limits.maxMembers);
    expect(PLANS.BUSINESS.limits.maxMembers).toBe(-1); // unlimited
  });

  it('activatePlan is idempotent by webhook event id', async () => {
    const moduleRef = await Test.createTestingModule({
      providers: [
        BillingService,
        { provide: PrismaService, useValue: {
          webhookEvent: { findUnique: jest.fn().mockResolvedValue({ id: 'evt1' }), create: jest.fn() },
          subscription: { upsert: jest.fn() },
        } },
        { provide: RbacService, useValue: { assert: jest.fn(), getMembership: jest.fn() } },
        { provide: ConfigService, useValue: { get: jest.fn().mockReturnValue(undefined) } },
      ],
    }).compile();
    const svc = moduleRef.get(BillingService);
    await expect(svc.activatePlan('ws1', 'PRO', 'evt1')).resolves.toEqual({ duplicate: true });
  });
});

describe('BillingService Stripe webhooks', () => {
  beforeEach(() => mockConstructEvent.mockReset());

  it('rejects invalid webhook signatures', async () => {
    const { svc } = await buildService();
    mockConstructEvent.mockImplementation(() => { throw new Error('bad signature'); });
    await expect(svc.handleWebhook(Buffer.from('{}'), 'sig_bad')).rejects.toThrow(/Invalid Stripe webhook signature/);
  });

  it('activates the plan on checkout.session.completed', async () => {
    const { svc, prisma } = await buildService();
    mockConstructEvent.mockReturnValue({
      id: 'evt_co', type: 'checkout.session.completed',
      data: { object: { metadata: { workspaceId: 'ws1', tier: 'PRO' }, customer: 'cus_1', subscription: 'sub_1' } },
    });
    await svc.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { workspaceId: 'ws1' }, update: expect.objectContaining({ plan: 'PRO', status: 'active' }) }),
    );
  });

  it('downgrades to FREE when the subscription is deleted', async () => {
    const { svc, prisma } = await buildService();
    mockConstructEvent.mockReturnValue({
      id: 'evt_del', type: 'customer.subscription.deleted',
      data: { object: { id: 'sub_1', customer: 'cus_1', status: 'canceled', metadata: { workspaceId: 'ws1', tier: 'PRO' } } },
    });
    await svc.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ plan: 'FREE', status: 'canceled' }) }),
    );
  });

  it('marks past_due on invoice.payment_failed without changing the plan', async () => {
    const { svc, prisma } = await buildService();
    mockConstructEvent.mockReturnValue({
      id: 'evt_inv', type: 'invoice.payment_failed',
      data: { object: { subscription: 'sub_1', customer: 'cus_1' } },
    });
    await svc.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.subscription.updateMany).toHaveBeenCalledWith({ where: { stripeSubscriptionId: 'sub_1' }, data: { status: 'past_due' } });
    expect(prisma.subscription.upsert).not.toHaveBeenCalled();
  });

  it('is idempotent: duplicate event ids do not mutate state', async () => {
    const { svc, prisma } = await buildService();
    prisma.webhookEvent.findUnique.mockResolvedValue({ id: 'evt_co' });
    mockConstructEvent.mockReturnValue({
      id: 'evt_co', type: 'checkout.session.completed',
      data: { object: { metadata: { workspaceId: 'ws1', tier: 'PRO' }, customer: 'cus_1', subscription: 'sub_1' } },
    });
    await expect(svc.handleWebhook(Buffer.from('{}'), 'sig')).resolves.toEqual({ duplicate: true });
    expect(prisma.subscription.upsert).not.toHaveBeenCalled();
  });

  // Regression (prod QA 2026-12-15): Stripe delivers subscription.created
  // (status `incomplete`) possibly AFTER checkout.session.completed activated
  // the plan. The stale event must not downgrade PRO/active to FREE/canceled.
  it('ignores a stale incomplete subscription event for an entitled workspace', async () => {
    const { svc, prisma } = await buildService();
    prisma.subscription.findUnique.mockResolvedValue({ workspaceId: 'ws1', plan: 'PRO', status: 'active' });
    mockConstructEvent.mockReturnValue({
      id: 'evt_stale', type: 'customer.subscription.created',
      data: { object: { id: 'sub_1', customer: 'cus_1', status: 'incomplete', metadata: { workspaceId: 'ws1', tier: 'PRO' } } },
    });
    const res = await svc.handleWebhook(Buffer.from('{}'), 'sig');
    expect(res).toMatchObject({ ignored: 'stale-status' });
    expect(prisma.subscription.upsert).not.toHaveBeenCalled();
  });

  it('records incomplete status (not canceled) before first payment', async () => {
    const { svc, prisma } = await buildService();
    mockConstructEvent.mockReturnValue({
      id: 'evt_inc', type: 'customer.subscription.created',
      data: { object: { id: 'sub_1', customer: 'cus_1', status: 'incomplete', metadata: { workspaceId: 'ws1', tier: 'PRO' } } },
    });
    await svc.handleWebhook(Buffer.from('{}'), 'sig');
    expect(prisma.subscription.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ update: expect.objectContaining({ plan: 'FREE', status: 'incomplete' }) }),
    );
  });

  it('refuses checkout for the FREE tier', async () => {
    const { svc } = await buildService();
    await expect(svc.createCheckout('ws1', 'u1', 'FREE')).rejects.toThrow(/FREE/);
  });

  it('refuses a portal session before any Stripe customer exists', async () => {
    const { svc } = await buildService();
    await expect(svc.createPortalSession('ws1', 'u1')).rejects.toThrow(/No Stripe customer/);
  });
});
