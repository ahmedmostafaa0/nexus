import { Test } from '@nestjs/testing';
import { BillingService, PLANS } from './billing.service';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';
import { ConfigService } from '@nestjs/config';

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
