import {
  Body,
  Controller,
  Get,
  Param,
  ParseIntPipe,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { Transform } from 'class-transformer';
import { IsDateString, IsIn, IsNumber, Min } from 'class-validator';
import { CurrentUser } from '../../common/decorators/current-user.decorator.js';
import { currencies, dateOnly } from '../../common/finance.js';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard.js';
import type { AuthenticatedUser } from '../../common/interfaces/authenticated-user.interface.js';
import { CardStatementService } from './card-statement.service.js';
import { FxService } from './fx.service.js';

class QuoteQuery {
  @IsIn(currencies) from: string;
  @IsIn(currencies) to: string;
  @IsDateString({ strict: true, strictSeparator: true }) date: string;
}

class StatementInput {
  @IsDateString({ strict: true, strictSeparator: true }) closeDate: string;
  @IsDateString({ strict: true, strictSeparator: true }) dueDate: string;
  @Transform(({ value }) =>
    typeof value === 'string' && /^-?\d+(?:\.\d{1,2})?$/.test(value) ? Number(value) : value,
  )
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  minimum: number;
}

@Controller()
@UseGuards(JwtAuthGuard)
export class FinanceController {
  constructor(
    private readonly fx: FxService,
    private readonly cardStatements: CardStatementService,
  ) {}

  @Get('fx/quote')
  quote(@Query() query: QuoteQuery) {
    return this.fx.quote(
      query.from,
      query.to,
      dateOnly(query.date).toISOString().slice(0, 10),
    );
  }

  @Get('wallets/:id/statements')
  statements(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
  ) {
    return this.cardStatements.listStatements(user.id, id);
  }

  @Post('wallets/:id/statements')
  close(
    @CurrentUser() user: AuthenticatedUser,
    @Param('id', ParseIntPipe) id: number,
    @Body() dto: StatementInput,
  ) {
    return this.cardStatements.closeStatement(user.id, id, dto);
  }
}
