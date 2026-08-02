import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { LoansService } from './loans.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateLoanDto, UpdateLoanDto } from './loans.dto';

@Controller('loans')
export class LoansController {
  constructor(private loans: LoansService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.loans.list(user, scope);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.loans.summary(user, scope);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateLoanDto) {
    return this.loans.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateLoanDto) {
    return this.loans.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.loans.remove(user, id);
  }
}
