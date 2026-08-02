import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { InsuranceService } from './insurance.service';
import { CurrentUser, AuthUser } from '../common/decorators/current-user.decorator';
import { CreateInsuranceClaimDto, CreateInsuranceDto, UpdateInsuranceDto } from './insurance.dto';

@Controller('insurance')
export class InsuranceController {
  constructor(private insurance: InsuranceService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.insurance.list(user, scope);
  }

  @Get('summary')
  summary(@CurrentUser() user: AuthUser, @Query('scope') scope?: string) {
    return this.insurance.summary(user, scope);
  }

  @Get(':id')
  findOne(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.insurance.findOne(user, id);
  }

  @Post()
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateInsuranceDto) {
    return this.insurance.create(user, dto);
  }

  @Post(':id/claims')
  addClaim(
    @CurrentUser() user: AuthUser,
    @Param('id') id: string,
    @Body() dto: CreateInsuranceClaimDto,
  ) {
    return this.insurance.addClaim(user, id, dto);
  }

  @Patch(':id')
  update(@CurrentUser() user: AuthUser, @Param('id') id: string, @Body() dto: UpdateInsuranceDto) {
    return this.insurance.update(user, id, dto);
  }

  @Delete(':id')
  remove(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    return this.insurance.remove(user, id);
  }
}
