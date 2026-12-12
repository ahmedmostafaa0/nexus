import { Global, Module } from '@nestjs/common';
import { DueDateSchedulerService } from './due-date.scheduler';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';

@Global()
@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, DueDateSchedulerService],
  exports: [NotificationsService],
})
export class NotificationsModule {}
