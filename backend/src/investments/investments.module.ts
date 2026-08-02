import { Module } from '@nestjs/common';
import { InvestmentsController } from './investments.controller';
import { SipsController } from './sips.controller';
import { InvestmentsService } from './investments.service';
import { SipsService } from './sips.service';

@Module({
  controllers: [InvestmentsController, SipsController],
  providers: [InvestmentsService, SipsService],
  exports: [InvestmentsService, SipsService],
})
export class InvestmentsModule {}
