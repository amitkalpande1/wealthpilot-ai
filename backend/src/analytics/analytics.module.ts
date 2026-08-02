import { Module } from '@nestjs/common';
import { AnalyticsController } from './analytics.controller';
import { AnalyticsService } from './analytics.service';
import { SnapshotService } from './snapshot.service';

@Module({
  controllers: [AnalyticsController],
  providers: [AnalyticsService, SnapshotService],
  exports: [AnalyticsService, SnapshotService],
})
export class AnalyticsModule {}
