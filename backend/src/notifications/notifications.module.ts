import { Module } from '@nestjs/common';
import { NotificationsController } from './notifications.controller';
import { NotificationsService } from './notifications.service';
import { AlertsCron } from './alerts.cron';

@Module({
  controllers: [NotificationsController],
  providers: [NotificationsService, AlertsCron],
  exports: [NotificationsService],
})
export class NotificationsModule {}
