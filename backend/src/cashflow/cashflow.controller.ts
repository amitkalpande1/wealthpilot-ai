import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import { CashflowService } from './cashflow.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateExpenseDto, CreateIncomeDto } from './cashflow.dto';

@Controller('cashflow')
export class CashflowController {
  constructor(private cashflow: CashflowService) {}

  @Get('income')
  listIncome(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('months') months?: string,
  ) {
    return this.cashflow.listIncome(user, scope, months);
  }

  @Post('income')
  createIncome(@CurrentUser() user: AuthUser, @Body() dto: CreateIncomeDto) {
    return this.cashflow.createIncome(user, dto);
  }

  @Get('expenses')
  listExpenses(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('months') months?: string,
  ) {
    return this.cashflow.listExpenses(user, scope, months);
  }

  @Post('expenses')
  createExpense(@CurrentUser() user: AuthUser, @Body() dto: CreateExpenseDto) {
    return this.cashflow.createExpense(user, dto);
  }

  @Get('summary')
  summary(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('months') months?: string,
  ) {
    return this.cashflow.summary(user, scope, months);
  }
}
