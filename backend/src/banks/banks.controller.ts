import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { BanksService } from './banks.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateBankAccountDto, UpdateBankAccountDto } from './banks.dto';

@Controller('banks')
export class BanksController {
  constructor(private banks: BanksService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.banks.list(user, scope);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.banks.summary(user, scope);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateBankAccountDto) {
    return this.banks.create(user, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateBankAccountDto) {
    return this.banks.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.banks.remove(user, id);
  }
}
