import { Body, Controller, Get, Param, Patch } from '@nestjs/common';
import { IsNumber, Min } from 'class-validator';
import { Currency } from '@prisma/client';
import { BadRequestException } from '@nestjs/common';
import { FxService } from './fx.service';

class UpdateFxRateDto {
  @IsNumber()
  @Min(0.0001)
  toInr: number;
}

@Controller('fx')
export class FxController {
  constructor(private fx: FxService) {}

  @Get()
  async rates() {
    const rates = await this.fx.getRates();
    return (Object.keys(rates) as Currency[]).map((code) => ({ code, toInr: rates[code] }));
  }

  @Patch(':code')
  update(@Param('code') code: string, @Body() dto: UpdateFxRateDto) {
    if (!Object.values(Currency).includes(code as Currency)) {
      throw new BadRequestException(`Unknown currency ${code}`);
    }
    return this.fx.updateRate(code as Currency, dto.toInr);
  }
}
