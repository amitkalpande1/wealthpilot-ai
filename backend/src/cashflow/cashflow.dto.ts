import { IsBoolean, IsDateString, IsEnum, IsNumber, IsOptional, IsString, Min } from 'class-validator';
import { Currency, IncomeType } from '@prisma/client';

export class CreateIncomeDto {
  @IsOptional()
  @IsEnum(IncomeType)
  type?: IncomeType;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsDateString()
  date: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsBoolean()
  taxable?: boolean;
}

export class CreateExpenseDto {
  @IsString()
  category: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsDateString()
  date: string;

  @IsOptional()
  @IsString()
  description?: string;
}
