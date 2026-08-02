import { Module } from '@nestjs/common';
import { AdvisorModule } from '../advisor/advisor.module';
import { DashboardController } from './dashboard.controller';
import { DashboardService } from './dashboard.service';

@Module({
  imports: [AdvisorModule],
  controllers: [DashboardController],
  providers: [DashboardService],
})
export class DashboardModule {}
