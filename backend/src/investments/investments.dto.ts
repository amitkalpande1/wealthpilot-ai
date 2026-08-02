import {
  IsBoolean,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { Currency, InvestmentType, RiskLevel, TxnType } from '@prisma/client';

export class CreateInvestmentDto {
  @IsEnum(InvestmentType)
  type: InvestmentType;

  @IsString()
  name: string;

  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsOptional()
  @IsString()
  fundHouse?: string;

  @IsOptional()
  @IsString()
  category?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  units?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  avgBuyPrice?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  currentNav?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  investedAmount?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  currentValue?: number;

  @IsOptional()
  @IsEnum(RiskLevel)
  risk?: RiskLevel;

  @IsOptional()
  @IsNumber()
  @Min(0)
  expenseRatio?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  interestRate?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  areaSqft?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  rentalYieldPct?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsDateString()
  maturityDate?: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100)
  targetAllocationPct?: number;

  @IsOptional()
  @IsString()
  goalId?: string;

  @IsOptional()
  @IsString()
  notes?: string;
}

export class UpdateInvestmentDto extends CreateInvestmentDto {
  @IsOptional()
  @IsEnum(InvestmentType)
  declare type: InvestmentType;

  @IsOptional()
  @IsString()
  declare name: string;
}

export class CreateInvestmentTxnDto {
  @IsEnum(TxnType)
  type: TxnType;

  @IsDateString()
  date: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  units?: number;

  @IsOptional()
  @IsNumber()
  @Min(0)
  nav?: number;
}

export class CreateSipDto {
  @IsString()
  name: string;

  @IsNumber()
  @Min(0)
  amount: number;

  @IsOptional()
  @IsEnum(Currency)
  currency?: Currency;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(31)
  dayOfMonth?: number;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  @IsOptional()
  @IsNumber()
  @Min(0)
  stepUpPct?: number;

  @IsOptional()
  @IsDateString()
  startDate?: string;

  @IsOptional()
  @IsString()
  investmentId?: string;
}

export class UpdateSipDto extends CreateSipDto {
  @IsOptional()
  @IsString()
  declare name: string;

  @IsOptional()
  @IsNumber()
  @Min(0)
  declare amount: number;
}
