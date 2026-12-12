import {
  BadRequestException, ConflictException, Injectable, Logger, UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcryptjs';
import { createHash, randomBytes } from 'crypto';
import { PrismaService } from '../../common/prisma.service';
import { MailerService } from '../../common/services/mailer.service';
import { RegisterDto, LoginDto } from './auth.dto';

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mailer: MailerService,
  ) {}

  private hashToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  private async issueTokens(user: { id: string; email: string; name: string }) {
    const accessToken = await this.jwt.signAsync(
      { sub: user.id, email: user.email, name: user.name },
      { secret: this.config.get<string>('JWT_SECRET'), expiresIn: Number(this.config.get('JWT_ACCESS_TTL') ?? 900) },
    );
    const rawRefresh = randomBytes(48).toString('hex');
    const ttlDays = Number(this.config.get('JWT_REFRESH_TTL_DAYS') ?? 30);
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        tokenHash: this.hashToken(rawRefresh),
        expiresAt: new Date(Date.now() + ttlDays * 86400_000),
      },
    });
    return { accessToken, refreshToken: rawRefresh };
  }

  private async createEmailToken(userId: string, type: 'VERIFY_EMAIL' | 'PASSWORD_RESET', ttlMinutes = 60) {
    const raw = randomBytes(32).toString('hex');
    await this.prisma.emailToken.create({
      data: { userId, type, tokenHash: this.hashToken(raw), expiresAt: new Date(Date.now() + ttlMinutes * 60_000) },
    });
    return raw;
  }

  private webUrl() { return this.config.get<string>('WEB_URL') ?? 'http://localhost:3000'; }

  async register(dto: RegisterDto) {
    const existing = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    if (existing) throw new ConflictException('An account with this email already exists');
    const passwordHash = await bcrypt.hash(dto.password, 12);
    const user = await this.prisma.user.create({
      data: { email: dto.email.toLowerCase(), name: dto.name, passwordHash },
    });
    const raw = await this.createEmailToken(user.id, 'VERIFY_EMAIL', 24 * 60);
    await this.mailer.sendVerification(user.email, user.name, `${this.webUrl()}/verify-email?token=${raw}`);
    const tokens = await this.issueTokens(user);
    return { user: this.publicUser(user), ...tokens };
  }

  async login(dto: LoginDto) {
    const user = await this.prisma.user.findUnique({ where: { email: dto.email.toLowerCase() } });
    // Generic error: do not reveal whether the account exists.
    if (!user) throw new UnauthorizedException('Invalid email or password');
    const ok = await bcrypt.compare(dto.password, user.passwordHash);
    if (!ok) throw new UnauthorizedException('Invalid email or password');
    await this.prisma.user.update({ where: { id: user.id }, data: { lastSeenAt: new Date() } });
    const tokens = await this.issueTokens(user);
    return { user: this.publicUser(user), ...tokens };
  }

  async refresh(rawToken: string) {
    const stored = await this.prisma.refreshToken.findUnique({ where: { tokenHash: this.hashToken(rawToken) } });
    if (!stored || stored.revokedAt || stored.expiresAt < new Date()) {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }
    // Rotate: revoke presented token, issue a new pair.
    await this.prisma.refreshToken.update({ where: { id: stored.id }, data: { revokedAt: new Date() } });
    const user = await this.prisma.user.findUnique({ where: { id: stored.userId } });
    if (!user) throw new UnauthorizedException('User not found');
    const tokens = await this.issueTokens(user);
    return { user: this.publicUser(user), ...tokens };
  }

  async logout(rawToken: string) {
    if (rawToken) {
      await this.prisma.refreshToken.updateMany({
        where: { tokenHash: this.hashToken(rawToken) }, data: { revokedAt: new Date() },
      });
    }
    return { ok: true };
  }

  async verifyEmail(rawToken: string) {
    const row = await this.prisma.emailToken.findUnique({ where: { tokenHash: this.hashToken(rawToken) } });
    if (!row || row.type !== 'VERIFY_EMAIL' || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired verification link');
    }
    await this.prisma.emailToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    await this.prisma.user.update({ where: { id: row.userId }, data: { emailVerified: true, emailVerifiedAt: new Date() } });
    return { ok: true };
  }

  async resendVerification(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user && !user.emailVerified) {
      const raw = await this.createEmailToken(user.id, 'VERIFY_EMAIL', 24 * 60);
      await this.mailer.sendVerification(user.email, user.name, `${this.webUrl()}/verify-email?token=${raw}`);
    }
    return { ok: true }; // always ok: no account enumeration
  }

  async forgotPassword(email: string) {
    const user = await this.prisma.user.findUnique({ where: { email: email.toLowerCase() } });
    if (user) {
      const raw = await this.createEmailToken(user.id, 'PASSWORD_RESET', 60);
      await this.mailer.sendPasswordReset(user.email, `${this.webUrl()}/reset-password?token=${raw}`);
    }
    return { ok: true };
  }

  async resetPassword(rawToken: string, newPassword: string) {
    const row = await this.prisma.emailToken.findUnique({ where: { tokenHash: this.hashToken(rawToken) } });
    if (!row || row.type !== 'PASSWORD_RESET' || row.usedAt || row.expiresAt < new Date()) {
      throw new BadRequestException('Invalid or expired reset link');
    }
    await this.prisma.emailToken.update({ where: { id: row.id }, data: { usedAt: new Date() } });
    const passwordHash = await bcrypt.hash(newPassword, 12);
    await this.prisma.user.update({ where: { id: row.userId }, data: { passwordHash } });
    // Revoke all sessions after a password reset.
    await this.prisma.refreshToken.updateMany({ where: { userId: row.userId }, data: { revokedAt: new Date() } });
    return { ok: true };
  }

  publicUser(user: { id: string; email: string; name: string; avatarUrl: string | null; emailVerified: boolean }) {
    return { id: user.id, email: user.email, name: user.name, avatarUrl: user.avatarUrl, emailVerified: user.emailVerified };
  }
}
