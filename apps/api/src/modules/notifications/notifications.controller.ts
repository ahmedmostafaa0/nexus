import { Body, Controller, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsBoolean, IsOptional } from 'class-validator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma.service';
import { pageArgs, paginate } from '../../common/pagination';

class MarkReadDto { @IsOptional() @IsBoolean() all?: boolean }

@ApiTags('notifications')
@ApiBearerAuth()
@Controller('notifications')
export class NotificationsController {
  constructor(private readonly prisma: PrismaService) {}

  @Get()
  async list(@CurrentUser() user: AuthUser, @Query('page') page?: string, @Query('limit') limit?: string, @Query('unreadOnly') unreadOnly?: string) {
    const args = pageArgs({ page: page ? Number(page) : 1, limit: limit ? Number(limit) : 20 });
    const where = { userId: user.id, ...(unreadOnly === 'true' ? { readAt: null } : {}) };
    const [items, total, unread] = await Promise.all([
      this.prisma.notification.findMany({ where, orderBy: { createdAt: 'desc' }, skip: args.skip, take: args.take }),
      this.prisma.notification.count({ where }),
      this.prisma.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);
    return { ...paginate(items, total, args), unreadCount: unread };
  }

  @Patch(':id/read')
  async markRead(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.prisma.notification.updateMany({ where: { id, userId: user.id }, data: { readAt: new Date() } });
  }

  @Post('read-all')
  async markAll(@CurrentUser() user: AuthUser, @Body() _dto: MarkReadDto) {
    const r = await this.prisma.notification.updateMany({ where: { userId: user.id, readAt: null }, data: { readAt: new Date() } });
    return { updated: r.count };
  }
}
