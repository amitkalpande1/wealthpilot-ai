import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { InvestmentsService } from './investments.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateInvestmentDto, CreateInvestmentTxnDto, UpdateInvestmentDto } from './investments.dto';

@Controller('investments')
export class InvestmentsController {
  constructor(private investments: InvestmentsService) {}

  @Get()
  list(
    @CurrentUser() user: AuthUser,
    @Query('scope') scope?: string,
    @Query('type') type?: string,
  ) {
    return this.investments.list(user, scope, type);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.investments.summary(user, scope);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.investments.findOne(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateInvestmentDto) {
    return this.investments.create(user, dto);
  }

  @Post(':id/transactions')
  addTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateInvestmentTxnDto,
  ) {
    return this.investments.addTransaction(user, id, dto);
  }

  @Delete(':id/transactions/:txnId')
  removeTransaction(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Param('txnId') txnId: string,
  ) {
    return this.investments.removeTransaction(user, id, txnId);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateInvestmentDto) {
    return this.investments.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.investments.remove(user, id);
  }
}
