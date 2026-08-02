import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';
import { TaxRegime } from '@prisma/client';

export class UpdateTaxProfileDto {
  @IsOptional()
  @IsString()
  financialYear?: string;

  @IsOptional()
  @IsEnum(TaxRegime)
  regime?: TaxRegime;

  @IsOptional()
  @IsNumber()
  @Min(0)
  grossSalary?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  otherIncome?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  savingsInterest?: number;

  @IsOptional()
  @IsNumber()
  capitalGains?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  dividendIncome?: number;

  /** JSON object of section -> amount, e.g. { "80C": 150000, "80D": 25000 } */
  @IsOptional()
  @IsObject()
  deductions?: Record<string, number>;

  @IsOptional()
  @IsNumber()
  @Min(0)
  taxPaid?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  advanceTaxPaid?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  tdsDeducted?: number;

  @IsOptional()
  @IsBoolean()
  itrFiled?: boolean;

  @IsOptional()
  @IsDateString()
  itrFiledDate?: string;
}
