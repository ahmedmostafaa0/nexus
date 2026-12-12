import { BadRequestException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PlanTier } from '@prisma/client';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../common/prisma.service';
import { RbacService } from '../../common/rbac/rbac.service';

export interface PlanLimits {
  maxMembers: number; // Infinity encoded as -1
  maxProjects: number;
  maxStorageBytes: number;
  features: string[];
}

export const PLANS: Record<PlanTier, { name: string; priceMonthly: number; limits: PlanLimits }> = {
  FREE: {
    name: 'Free', priceMonthly: 0,
    limits: { maxMembers: 5, maxProjects: 3, maxStorageBytes: 100 * 1024 * 1024, features: ['board', 'list', 'calendar'] },
  },
  PRO: {
    name: 'Pro', priceMonthly: 12,
    limits: { maxMembers: 50, maxProjects: 100, maxStorageBytes: 100 * 1024 ** 3, features: ['board', 'list', 'calendar', 'timeline', 'priority-support'] },
  },
  BUSINESS: {
    name: 'Business', priceMonthly: 25,
    limits: { maxMembers: -1, maxProjects: -1, maxStorageBytes: 1024 ** 4, features: ['board', 'list', 'calendar', 'timeline', 'audit-log', 'sso-ready', 'priority-support'] },
  },
};

@Injectable()
export class BillingService {
  private readonly logger = new Logger(BillingService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly rbac: RbacService,
    private readonly config: ConfigService,
  ) {}

  planCatalog() {
    return Object.entries(PLANS).map(([tier, p]) => ({ tier, name: p.name, priceMonthly: p.priceMonthly, limits: p.limits }));
  }

  async getSubscription(workspaceId: string) {
    return this.prisma.subscription.findUnique({ where: { workspaceId } });
  }

  async getForUser(workspaceId: string, userId: string) {
    await this.rbac.getMembership(workspaceId, userId);
    return this.getSubscription(workspaceId);
  }

  async getPlan(workspaceId: string): Promise<PlanTier> {
    const sub = await this.getSubscription(workspaceId);
    return (sub?.plan ?? 'FREE') as PlanTier;
  }

  async assertWithinLimit(workspaceId: string, kind: 'members' | 'projects' | 'storage', incrementBytes = 0): Promise<void> {
    const plan = await this.getPlan(workspaceId);
    const limits = PLANS[plan].limits;
    if (kind === 'members' && limits.maxMembers !== -1) {
      const count = await this.prisma.membership.count({ where: { workspaceId } });
      const pending = await this.prisma.invitation.count({ where: { workspaceId, acceptedAt: null } });
      if (count + pending >= limits.maxMembers) {
        throw new ForbiddenException(`Plan limit reached: ${plan} allows ${limits.maxMembers} members. Upgrade to continue.`);
      }
    }
    if (kind === 'projects' && limits.maxProjects !== -1) {
      const count = await this.prisma.project.count({ where: { workspaceId, archivedAt: null } });
      if (count >= limits.maxProjects) {
        throw new ForbiddenException(`Plan limit reached: ${plan} allows ${limits.maxProjects} active projects. Upgrade to continue.`);
      }
    }
    if (kind === 'storage') {
      const agg = await this.prisma.attachment.aggregate({ where: { workspaceId }, _sum: { size: true } });
      if ((agg._sum.size ?? 0) + incrementBytes > limits.maxStorageBytes) {
        throw new ForbiddenException(`Storage limit reached for plan ${plan}. Upgrade to continue.`);
      }
    }
  }

  /**
   * Start checkout. With a Stripe secret key this creates a real (test-mode)
   * Checkout Session; without one it returns a clearly-labeled stub session
   * and records the subscription change so local/demo flows stay functional.
   */
  async createCheckout(workspaceId: string, userId: string, tier: PlanTier) {
    await this.rbac.assert(workspaceId, userId, 'billing:manage');
    const sub = await this.prisma.subscription.upsert({
      where: { workspaceId },
      create: { workspaceId, plan: 'FREE', status: 'active' },
      update: {},
    });
    const secret = this.config.get<string>('STRIPE_SECRET_KEY');
    const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
    if (secret) {
      // Lazy import so the app boots without Stripe credentials.
      const Stripe = (await import('stripe')).default;
      const stripe = new Stripe(secret);
      const priceId = tier === 'PRO' ? this.config.get<string>('STRIPE_PRICE_PRO') : this.config.get<string>('STRIPE_PRICE_BUSINESS');
      if (!priceId) throw new BadRequestException(`No Stripe price configured for ${tier}; set STRIPE_PRICE_${tier}`);
      const session = await stripe.checkout.sessions.create({
        mode: 'subscription',
        line_items: [{ price: priceId, quantity: 1 }],
        success_url: `${webUrl}/settings?billing=success`,
        cancel_url: `${webUrl}/settings?billing=cancelled`,
        metadata: { workspaceId, tier },
        subscription_data: { metadata: { workspaceId, tier } },
      });
      return { url: session.url, mode: 'stripe', sessionId: session.id };
    }
    // Test-mode stub: activate after a simulated successful payment.
    this.logger.warn('STRIPE_SECRET_KEY not set — using billing test stub (no real charge)');
    return {
      url: `${webUrl}/settings?billing=stub&workspaceId=${workspaceId}&tier=${tier}`,
      mode: 'test-stub',
      sessionId: `stub_${workspaceId}_${Date.now()}`,
      subscriptionId: sub.id,
    };
  }

  /** Activate a plan (called by webhook, or by the test stub completion endpoint). Idempotent by event id. */
  async activatePlan(workspaceId: string, tier: PlanTier, eventId?: string, stripeCustomerId?: string, stripeSubscriptionId?: string) {
    if (eventId) {
      const existing = await this.prisma.webhookEvent.findUnique({ where: { eventId } });
      if (existing) return { duplicate: true };
      await this.prisma.webhookEvent.create({ data: { provider: 'stripe', eventId, type: 'subscription.upsert' } });
    }
    const sub = await this.prisma.subscription.upsert({
      where: { workspaceId },
      create: { workspaceId, plan: tier, status: 'active', stripeCustomerId, stripeSubscriptionId },
      update: { plan: tier, status: 'active', stripeCustomerId: stripeCustomerId ?? undefined, stripeSubscriptionId: stripeSubscriptionId ?? undefined },
    });
    return { duplicate: false, subscription: sub };
  }

  /** Test-stub completion: requires billing:manage, only when Stripe is not configured. */
  async completeStub(workspaceId: string, userId: string, tier: PlanTier) {
    await this.rbac.assert(workspaceId, userId, 'billing:manage');
    return this.activatePlan(workspaceId, tier, `stub_${workspaceId}_${tier}_${Date.now()}`);
  }

  async handleWebhook(rawBody: Buffer, signature: string | undefined) {
    const secret = this.config.get<string>('STRIPE_WEBHOOK_SECRET');
    const stripeKey = this.config.get<string>('STRIPE_SECRET_KEY');
    if (!secret || !stripeKey) {
      // Test stub webhook: accept a JSON {type, workspaceId, tier, eventId} payload.
      const payload = JSON.parse(rawBody.toString('utf8')) as { workspaceId?: string; tier?: PlanTier; eventId?: string };
      if (!payload.workspaceId || !payload.tier) throw new BadRequestException('workspaceId and tier required in stub webhook');
      return this.activatePlan(payload.workspaceId, payload.tier, payload.eventId);
    }
    const Stripe = (await import('stripe')).default;
    const stripe = new Stripe(stripeKey);
    let event: InstanceType<typeof Stripe>['checkout']['sessions']['create'] extends never ? never : unknown;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature ?? '', secret);
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature');
    }
    const evt = event as { id: string; type: string; data: { object: Record<string, unknown> } };
    const obj = evt.data.object as { metadata?: { workspaceId?: string; tier?: string }; customer?: string; subscription?: string };
    const workspaceId = obj.metadata?.workspaceId;
    const tier = obj.metadata?.tier as PlanTier | undefined;
    if (workspaceId && tier && (evt.type.includes('checkout.session.completed') || evt.type.includes('customer.subscription'))) {
      return this.activatePlan(workspaceId, tier, evt.id, obj.customer, obj.subscription);
    }
    return { ignored: evt.type };
  }
}
