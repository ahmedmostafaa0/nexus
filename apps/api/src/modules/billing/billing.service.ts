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
    if (tier === 'FREE') throw new BadRequestException('The FREE plan does not require checkout');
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
        // Reuse the Stripe customer from a previous checkout when we have one.
        ...(sub.stripeCustomerId ? { customer: sub.stripeCustomerId } : {}),
        client_reference_id: workspaceId,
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

  /** Record a webhook event id once; returns true when it was already processed (idempotency). */
  private async alreadyProcessed(eventId?: string, eventType = 'subscription.upsert'): Promise<boolean> {
    if (!eventId) return false;
    const existing = await this.prisma.webhookEvent.findUnique({ where: { eventId } });
    if (existing) return true;
    await this.prisma.webhookEvent.create({ data: { provider: 'stripe', eventId, type: eventType } });
    return false;
  }

  private async upsertSubscription(
    workspaceId: string,
    data: { plan: PlanTier; status: string; stripeCustomerId?: string; stripeSubscriptionId?: string; currentPeriodEnd?: Date },
  ) {
    return this.prisma.subscription.upsert({
      where: { workspaceId },
      create: { workspaceId, plan: data.plan, status: data.status, stripeCustomerId: data.stripeCustomerId, stripeSubscriptionId: data.stripeSubscriptionId, currentPeriodEnd: data.currentPeriodEnd },
      update: { plan: data.plan, status: data.status, stripeCustomerId: data.stripeCustomerId ?? undefined, stripeSubscriptionId: data.stripeSubscriptionId ?? undefined, currentPeriodEnd: data.currentPeriodEnd },
    });
  }

  /** Activate a plan (called by webhook, or by the test stub completion endpoint). Idempotent by event id. */
  async activatePlan(workspaceId: string, tier: PlanTier, eventId?: string, stripeCustomerId?: string, stripeSubscriptionId?: string, eventType?: string) {
    if (await this.alreadyProcessed(eventId, eventType)) return { duplicate: true };
    const subscription = await this.upsertSubscription(workspaceId, { plan: tier, status: 'active', stripeCustomerId, stripeSubscriptionId });
    return { duplicate: false, subscription };
  }

  /** Sync entitlements from a Stripe subscription's status. Only active/trialing/past_due keep the paid plan.
   * Stripe does not guarantee webhook delivery order: a subscription.created event
   * (status `incomplete`, emitted before the first payment) can arrive AFTER
   * checkout.session.completed activated the plan. Pre-payment statuses must
   * never downgrade an entitled subscription; only an explicit `canceled`
   * status (or subscription.deleted) removes entitlements. */
  private async syncFromStripeSubscription(
    workspaceId: string,
    tier: PlanTier,
    stripeStatus: string,
    stripeCustomerId: string | undefined,
    stripeSubscriptionId: string | undefined,
    currentPeriodEnd: Date | undefined,
    eventId?: string,
    eventType?: string,
  ) {
    if (await this.alreadyProcessed(eventId, eventType)) return { duplicate: true };
    const entitled = stripeStatus === 'active' || stripeStatus === 'trialing' || stripeStatus === 'past_due';
    if (!entitled && stripeStatus !== 'canceled') {
      const existing = await this.prisma.subscription.findUnique({ where: { workspaceId } });
      if (existing && existing.plan !== 'FREE') {
        // Stale pre-payment event for an already-entitled workspace: ignore.
        return { duplicate: false, ignored: 'stale-status', subscription: existing };
      }
      // Not entitled yet: record Stripe ids without claiming cancellation.
      const subscription = await this.upsertSubscription(workspaceId, {
        plan: 'FREE',
        status: stripeStatus,
        stripeCustomerId,
        stripeSubscriptionId,
        currentPeriodEnd,
      });
      return { duplicate: false, subscription };
    }
    const subscription = await this.upsertSubscription(workspaceId, {
      plan: entitled ? tier : 'FREE',
      status: stripeStatus === 'past_due' ? 'past_due' : stripeStatus === 'trialing' ? 'trialing' : entitled ? 'active' : 'canceled',
      stripeCustomerId,
      stripeSubscriptionId,
      currentPeriodEnd,
    });
    return { duplicate: false, subscription };
  }

  /** Test-stub completion: requires billing:manage, only when Stripe is not configured. */
  async completeStub(workspaceId: string, userId: string, tier: PlanTier) {
    await this.rbac.assert(workspaceId, userId, 'billing:manage');
    return this.activatePlan(workspaceId, tier, `stub_${workspaceId}_${tier}_${Date.now()}`);
  }

  /** Stripe Customer Portal session (manage plan, cancel, update payment method). Requires a previous Stripe checkout. */
  async createPortalSession(workspaceId: string, userId: string) {
    await this.rbac.assert(workspaceId, userId, 'billing:manage');
    const secret = this.config.get<string>('STRIPE_SECRET_KEY');
    if (!secret) throw new BadRequestException('Stripe is not configured; there is no customer portal in test-stub mode');
    const sub = await this.getSubscription(workspaceId);
    if (!sub?.stripeCustomerId) throw new BadRequestException('No Stripe customer yet — subscribe to a paid plan first');
    const Stripe = (await import('stripe')).default;
    const stripe = new Stripe(secret);
    const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
    const session = await stripe.billingPortal.sessions.create({
      customer: sub.stripeCustomerId,
      return_url: `${webUrl}/settings?tab=billing`,
    });
    return { url: session.url, mode: 'stripe' };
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
    type StripeEvent = { id: string; type: string; data: { object: Record<string, unknown> } };
    let event: StripeEvent;
    try {
      event = stripe.webhooks.constructEvent(rawBody, signature ?? '', secret) as unknown as StripeEvent;
    } catch {
      throw new BadRequestException('Invalid Stripe webhook signature');
    }
    const evt = event;
    const obj = evt.data.object;
    const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
    const meta = (obj.metadata ?? {}) as Record<string, unknown>;
    const workspaceId = str(meta.workspaceId);
    const tier = str(meta.tier) as PlanTier | undefined;
    const customerId = str(obj.customer);
    // Subscription id: on invoice/checkout events it is `subscription`; on
    // customer.subscription.* events the object itself is the subscription.
    const subscriptionId = str(obj.subscription) ?? (evt.type.startsWith('customer.subscription') ? str(obj.id) : undefined);
    const periodEnd = typeof obj.current_period_end === 'number' ? new Date(obj.current_period_end * 1000) : undefined;

    switch (evt.type) {
      case 'checkout.session.completed': {
        if (!workspaceId || !tier) return { ignored: evt.type };
        return this.activatePlan(workspaceId, tier, evt.id, customerId, subscriptionId, evt.type);
      }
      case 'customer.subscription.created':
      case 'customer.subscription.updated': {
        const stripeStatus = str(obj.status) ?? 'active';
        let ws = workspaceId;
        let t = tier;
        if (!ws || !t) {
          const existing = subscriptionId
            ? await this.prisma.subscription.findFirst({ where: { stripeSubscriptionId: subscriptionId } })
            : null;
          ws = ws ?? existing?.workspaceId;
          t = t ?? (existing?.plan as PlanTier | undefined);
        }
        if (!ws || !t) return { ignored: evt.type };
        return this.syncFromStripeSubscription(ws, t, stripeStatus, customerId, subscriptionId, periodEnd, evt.id, evt.type);
      }
      case 'customer.subscription.deleted': {
        let ws = workspaceId;
        if (!ws && subscriptionId) {
          const existing = await this.prisma.subscription.findFirst({ where: { stripeSubscriptionId: subscriptionId } });
          ws = existing?.workspaceId;
        }
        if (!ws) return { ignored: evt.type };
        if (await this.alreadyProcessed(evt.id, evt.type)) return { duplicate: true };
        const subscription = await this.upsertSubscription(ws, {
          plan: 'FREE',
          status: 'canceled',
          stripeCustomerId: customerId,
          stripeSubscriptionId: subscriptionId,
        });
        return { duplicate: false, subscription };
      }
      case 'invoice.payment_failed':
      case 'invoice.payment_succeeded': {
        if (!subscriptionId) return { ignored: evt.type };
        if (await this.alreadyProcessed(evt.id, evt.type)) return { duplicate: true };
        await this.prisma.subscription.updateMany({
          where: { stripeSubscriptionId: subscriptionId },
          data: { status: evt.type === 'invoice.payment_failed' ? 'past_due' : 'active' },
        });
        return { duplicate: false };
      }
      default:
        return { ignored: evt.type };
    }
  }
}
