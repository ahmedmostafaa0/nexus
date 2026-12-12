import { Controller, Get, Res } from '@nestjs/common';
import type { Response } from 'express';
import { Public } from './common/decorators/public.decorator';
import { PrismaService } from './common/prisma.service';

@Controller('health')
export class HealthController {
  constructor(private readonly prisma: PrismaService) {}

  @Public()
  @Get()
  async health(@Res({ passthrough: true }) res: Response) {
    let db = 'down';
    try { await this.prisma.$queryRaw`SELECT 1`; db = 'up'; } catch { db = 'down'; }
    // Liveness/readiness probe: degraded (503) when the database is unreachable
    // so load balancers and deployment platforms can react.
    if (db !== 'up') res.status(503);
    return {
      status: db === 'up' ? 'ok' : 'degraded',
      db,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      version: '1.0.0',
    };
  }
}
