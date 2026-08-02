import { Body, Controller, Get, Param, Patch, Query } from '@nestjs/common';
import { TaxService } from './tax.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { UpdateTaxProfileDto } from './tax.dto';

@Controller('tax')
export class TaxController {
  constructor(private tax: TaxService) {}

  @Get()
  getProfile(@CurrentUser() user: AuthUser, @Query('fy') fy?: string) {
    return this.tax.getProfile(user, fy);
  }

  @Get('computation')
  computation(@CurrentUser() user: AuthUser, @Query('fy') fy?: string) {
    return this.tax.computation(user, fy);
  }

  @Get('suggestions')
  suggestions(@CurrentUser() user: AuthUser, @Query('fy') fy?: string) {
    return this.tax.suggestions(user, fy);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateTaxProfileDto) {
    return this.tax.update(user, id, dto);
  }
}
