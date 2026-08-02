import { Injectable } from '@nestjs/common';
import { Currency } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { num } from './finance';

export type FxRates = Record<Currency, number>;

/** Approximate market rates used to initialize the table; editable afterwards in Settings. */
const DEFAULT_RATES: Record<Currency, number> = {
  INR: 1,
  AED: 23.7,
  USD: 87.0,
};

@Injectable()
export class FxService {
  constructor(private prisma: PrismaService) {}

  /** Returns conversion rates to INR, creating missing rows with defaults on first use. */
  async getRates(): Promise<FxRates> {
    const rows = await this.prisma.fxRate.findMany();
    const rates = { ...DEFAULT_RATES };
    const missing = (Object.keys(DEFAULT_RATES) as Currency[]).filter(
      (code) => !rows.some((r) => r.code === code),
    );
    for (const code of missing) {
      await this.prisma.fxRate
        .create({ data: { code, toInr: DEFAULT_RATES[code] } })
        .catch(() => undefined);
    }
    for (const row of rows) rates[row.code] = num(row.toInr);
    rates.INR = 1;
    return rates;
  }

  async updateRate(code: Currency, toInr: number) {
    if (code === 'INR') return { code, toInr: 1 };
    return this.prisma.fxRate.upsert({
      where: { code },
      create: { code, toInr },
      update: { toInr },
    });
  }

  /** Convert an amount in `currency` to INR using the given (or freshly loaded) rates. */
  toInr(amount: number, currency: Currency | null | undefined, rates: FxRates): number {
    return amount * (rates[currency ?? 'INR'] ?? 1);
  }
}
