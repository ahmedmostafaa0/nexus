import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NotificationType } from '@prisma/client';
import { PrismaService } from '../../common/prisma.service';
import { MailerService } from '../../common/services/mailer.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

interface NotifyInput {
  userId: string;
  workspaceId?: string;
  type: NotificationType;
  title: string;
  body?: string;
  link?: string;
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly mailer: MailerService,
    private readonly realtime: RealtimeGateway,
    private readonly config: ConfigService,
  ) {}

  private prefsAllow(prefsJson: string, type: NotificationType): boolean {
    try {
      const prefs = JSON.parse(prefsJson || '{}') as Record<string, boolean>;
      return prefs[type] !== false;
    } catch { return true; }
  }

  async notify(input: NotifyInput) {
    const user = await this.prisma.user.findUnique({ where: { id: input.userId } });
    if (!user) return null;
    if (!this.prefsAllow(user.notificationPrefs, input.type)) return null;

    const notification = await this.prisma.notification.create({
      data: {
        userId: input.userId, workspaceId: input.workspaceId ?? null,
        type: input.type, title: input.title, body: input.body ?? null, link: input.link ?? null,
      },
    });
    this.realtime.emitToUser(input.userId, 'notification:new', notification);
    // Email only for important, user-enabled events (avoid noise).
    const emailTypes: NotificationType[] = ['TASK_ASSIGNED', 'MENTION', 'INVITATION', 'DUE_DATE'];
    let emailEnabled = true;
    try { emailEnabled = JSON.parse(user.notificationPrefs || '{}').email !== false; } catch { /* default */ }
    if (emailEnabled && emailTypes.includes(input.type)) {
      const webUrl = this.config.get<string>('WEB_URL') ?? 'http://localhost:3000';
      void this.mailer.sendNotification(user.email, input.title, input.body, `${webUrl}${input.link ?? ''}`);
    }
    return notification;
  }

  async notifyMany(userIds: string[], input: Omit<NotifyInput, 'userId'>) {
    const unique = [...new Set(userIds)];
    await Promise.all(unique.map((userId) => this.notify({ ...input, userId })));
  }
}
