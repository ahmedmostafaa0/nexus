import { Body, Controller, Get, Param, Post, Headers, BadRequestException, Req } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Request } from 'express';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsEnum } from 'class-validator';
import { PlanTier } from '@prisma/client';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { BillingService } from './billing.service';

class CheckoutDto { @IsEnum(PlanTier) tier!: PlanTier }
class StubCompleteDto { @IsEnum(PlanTier) tier!: PlanTier }

@ApiTags('billing')
@Controller()
export class BillingController {
  constructor(
    private readonly billing: BillingService,
    private readonly config: ConfigService,
  ) {}

  @Get('billing/plans')
  plans() { return this.billing.planCatalog(); }

  @ApiBearerAuth()
  @Get('workspaces/:workspaceId/billing')
  get(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.billing.getForUser(workspaceId, user.id);
  }

  @ApiBearerAuth()
  @Post('workspaces/:workspaceId/billing/checkout')
  checkout(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string, @Body() dto: CheckoutDto) {
    return this.billing.createCheckout(workspaceId, user.id, dto.tier);
  }

  @ApiBearerAuth()
  @Post('workspaces/:workspaceId/billing/portal')
  portal(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string) {
    return this.billing.createPortalSession(workspaceId, user.id);
  }

  /** Test-stub completion (no Stripe key configured). Real deployments rely on the webhook below. */
  @ApiBearerAuth()
  @Post('workspaces/:workspaceId/billing/complete-stub')
  async completeStub(@CurrentUser() user: AuthUser, @Param('workspaceId') workspaceId: string, @Body() dto: StubCompleteDto) {
    if (dto.tier === 'FREE') throw new BadRequestException('Cannot purchase FREE plan');
    if (this.config.get<string>('STRIPE_SECRET_KEY')) throw new BadRequestException('Stripe is configured; complete checkout via Stripe instead');
    return this.billing.completeStub(workspaceId, user.id, dto.tier);
  }

  @Public()
  @Post('billing/webhook')
  async webhook(@Req() req: Request & { rawBody?: Buffer }, @Body() body: unknown, @Headers('stripe-signature') signature?: string) {
    // Prefer the exact request bytes (rawBody parser in main.ts) for Stripe signature checks.
    const raw = req.rawBody ?? Buffer.from(JSON.stringify(body ?? {}));
    return this.billing.handleWebhook(raw, signature);
  }
}
