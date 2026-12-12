import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { CurrentUser, AuthUser } from '../../common/decorators/current-user.decorator';
import { PrismaService } from '../../common/prisma.service';

class UpdateProfileDto {
  @IsOptional() @IsString() @MaxLength(80) name?: string;
  @IsOptional() @IsString() @MaxLength(500) bio?: string;
  @IsOptional() @IsString() timezone?: string;
  @IsOptional() @IsString() avatarUrl?: string;
}
class PreferencesDto {
  @IsOptional() prefs?: Record<string, boolean>;
}

@ApiTags('users')
@ApiBearerAuth()
@Controller('me')
export class UsersController {
  constructor(private readonly prisma: PrismaService) {}

  private safe(userId: string) {
    return this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, email: true, name: true, avatarUrl: true, bio: true, timezone: true, emailVerified: true, notificationPrefs: true, createdAt: true },
    });
  }

  @Get() me(@CurrentUser() user: AuthUser) { return this.safe(user.id); }

  @Patch() async update(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    await this.prisma.user.update({
      where: { id: user.id },
      data: { name: dto.name, bio: dto.bio, timezone: dto.timezone, avatarUrl: dto.avatarUrl },
    });
    return this.safe(user.id);
  }

  @Patch('preferences') async preferences(@CurrentUser() user: AuthUser, @Body() dto: PreferencesDto) {
    const current = await this.prisma.user.findUnique({ where: { id: user.id }, select: { notificationPrefs: true } });
    let prefs: Record<string, unknown> = {};
    try { prefs = JSON.parse(current?.notificationPrefs ?? '{}'); } catch { prefs = {}; }
    const merged = { ...prefs, ...(dto.prefs ?? {}) };
    await this.prisma.user.update({ where: { id: user.id }, data: { notificationPrefs: JSON.stringify(merged) } });
    return { prefs: merged };
  }
}
