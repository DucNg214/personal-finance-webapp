import { Global, Module } from '@nestjs/common';
import { CardStatementService } from './card-statement.service.js';
import { FinanceController } from './finance.controller.js';
import { FxService } from './fx.service.js';

@Global()
@Module({
  providers: [FxService, CardStatementService],
  exports: [FxService, CardStatementService],
  controllers: [FinanceController],
})
export class FinanceModule {}
