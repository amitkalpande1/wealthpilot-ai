import { Global, Module } from '@nestjs/common';
import { ScopeService } from './scope.service';
import { FxService } from './fx.service';
import { FxController } from './fx.controller';

@Global()
@Module({
  controllers: [FxController],
  providers: [ScopeService, FxService],
  exports: [ScopeService, FxService],
})
export class CommonModule {}
