import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';
import { computeTaxNewRegime, computeTaxOldRegime, num } from '../common/finance';
import { UpdateTaxProfileDto } from './tax.dto';

const LIMIT_80C = 150000;
const LIMIT_80D = 25000;
const LIMIT_80CCD_1B = 50000;
const LIMIT_80TTA = 10000;

@Injectable()
export class TaxService {
  constructor(
    private prisma: PrismaService,
    private fx: FxService,
  ) {}

  /** Current Indian financial year label, e.g. "2025-26" (FY starts April 1). */
  currentFy(date = new Date()): string {
    const startYear = date.getMonth() >= 3 ? date.getFullYear() : date.getFullYear() - 1;
    return `${startYear}-${String((startYear + 1) % 100).padStart(2, '0')}`;
  }

  /** Find (or create with sensible defaults) the caller's tax profile for a financial year. */
  async getProfile(user: AuthUser, fy?: string) {
    const financialYear = fy || this.currentFy();
    const existing = await this.prisma.taxProfile.findUnique({
      where: { userId_financialYear: { userId: user.id, financialYear } },
    });
    if (existing) return existing;

    const profile = await this.prisma.user.findUnique({
      where: { id: user.id },
      select: { monthlySalary: true, salaryCurrency: true, annualBonus: true },
    });
    const rates = await this.fx.getRates();
    const grossSalary =
      this.fx.toInr(num(profile?.monthlySalary), profile?.salaryCurrency, rates) * 12 + num(profile?.annualBonus);
    return this.prisma.taxProfile.create({
      data: { userId: user.id, financialYear, grossSalary },
    });
  }

  async update(user: AuthUser, id: string, dto: UpdateTaxProfileDto) {
    const owned = await this.prisma.taxProfile.findFirst({ where: { id, userId: user.id } });
    if (!owned) throw new NotFoundException('Tax profile not found');
    const { itrFiledDate, ...rest } = dto;
    return this.prisma.taxProfile.update({
      where: { id },
      data: {
        ...rest,
        ...(itrFiledDate !== undefined ? { itrFiledDate: new Date(itrFiledDate) } : {}),
      },
    });
  }

  private grossIncome(profile: {
    grossSalary: unknown;
    otherIncome: unknown;
    savingsInterest: unknown;
    capitalGains: unknown;
    dividendIncome: unknown;
  }): number {
    return (
      num(profile.grossSalary) +
      num(profile.otherIncome) +
      num(profile.savingsInterest) +
      num(profile.capitalGains) +
      num(profile.dividendIncome)
    );
  }

  private totalDeductions(deductions: unknown): number {
    if (!deductions || typeof deductions !== 'object') return 0;
    let total = 0;
    for (const v of Object.values(deductions as Record<string, unknown>)) total += num(v);
    return total;
  }

  async computation(user: AuthUser, fy?: string) {
    const profile = await this.getProfile(user, fy);
    const gross = this.grossIncome(profile);
    const deductions = this.totalDeductions(profile.deductions);

    const oldRegime = computeTaxOldRegime(gross, deductions);
    const newRegime = computeTaxNewRegime(gross);
    const recommended = oldRegime.total <= newRegime.total ? 'OLD' : 'NEW';
    const recommendedTotal = recommended === 'OLD' ? oldRegime.total : newRegime.total;
    const savings = Math.abs(oldRegime.total - newRegime.total);

    const paid = num(profile.taxPaid) + num(profile.advanceTaxPaid) + num(profile.tdsDeducted);
    const taxDue = Math.max(0, recommendedTotal - paid);
    const refundExpected = Math.max(0, paid - recommendedTotal);

    return { oldRegime, newRegime, recommended, savings, taxDue, refundExpected };
  }

  async suggestions(user: AuthUser, fy?: string) {
    const profile = await this.getProfile(user, fy);
    const computation = await this.computation(user, fy);
    const deductions =
      profile.deductions && typeof profile.deductions === 'object'
        ? (profile.deductions as Record<string, unknown>)
        : {};

    const inr = (n: number) => `₹${Math.round(n).toLocaleString('en-IN')}`;
    const suggestions: Array<{ title: string; detail: string; impact: string }> = [];

    const used80C = num(deductions['80C']);
    if (used80C < LIMIT_80C) {
      const gap = LIMIT_80C - used80C;
      suggestions.push({
        title: 'Maximise Section 80C',
        detail: `You have used ${inr(used80C)} of the ${inr(LIMIT_80C)} Section 80C limit. Invest ${inr(gap)} more in ELSS, PPF, EPF, NSC or life insurance premium to use it fully (old regime).`,
        impact: `Reduce taxable income by ${inr(gap)} under the old regime`,
      });
    }

    const used80D = num(deductions['80D']);
    if (used80D < LIMIT_80D) {
      const gap = LIMIT_80D - used80D;
      suggestions.push({
        title: 'Use Section 80D health insurance deduction',
        detail: `You have claimed ${inr(used80D)} of the ${inr(LIMIT_80D)} Section 80D limit for health insurance premiums. Paying ${inr(gap)} more towards health cover for self/family qualifies (old regime).`,
        impact: `Reduce taxable income by up to ${inr(gap)} under the old regime`,
      });
    }

    const usedNps = num(deductions['80CCD(1B)'] ?? deductions['80CCD1B']);
    if (usedNps < LIMIT_80CCD_1B) {
      const gap = LIMIT_80CCD_1B - usedNps;
      suggestions.push({
        title: 'Invest in NPS under 80CCD(1B)',
        detail: `The additional NPS deduction of ${inr(LIMIT_80CCD_1B)} under Section 80CCD(1B) is ${usedNps > 0 ? 'partially' : 'entirely'} unused. Contributing ${inr(gap)} to NPS Tier-1 claims it over and above 80C.`,
        impact: `Reduce taxable income by ${inr(gap)} under the old regime`,
      });
    }

    if (computation.recommended !== profile.regime && computation.savings > 0) {
      suggestions.push({
        title: `Switch to the ${computation.recommended === 'OLD' ? 'old' : 'new'} tax regime`,
        detail: `Your current regime is ${profile.regime}, but the ${computation.recommended} regime works out cheaper for FY ${profile.financialYear} given your income and deductions.`,
        impact: `Save ${inr(computation.savings)} in tax this year`,
      });
    }

    if (computation.taxDue > 10000) {
      suggestions.push({
        title: 'Pay advance tax',
        detail: `Your estimated remaining tax liability is ${inr(computation.taxDue)}, which exceeds ₹10,000. Pay advance tax in quarterly instalments (Jun 15, Sep 15, Dec 15, Mar 15) to avoid interest under Sections 234B/234C.`,
        impact: `Avoid penal interest on ${inr(computation.taxDue)} of tax due`,
      });
    }

    const savingsInterest = num(profile.savingsInterest);
    if (savingsInterest > LIMIT_80TTA) {
      const taxable = savingsInterest - LIMIT_80TTA;
      suggestions.push({
        title: 'Savings interest exceeds the 80TTA limit',
        detail: `Your savings account interest of ${inr(savingsInterest)} exceeds the ${inr(LIMIT_80TTA)} exempt under Section 80TTA; ${inr(taxable)} is taxable. Consider moving idle cash to liquid/debt funds or FDs for better post-tax returns.`,
        impact: `${inr(taxable)} of interest is taxable at your slab rate`,
      });
    }

    return suggestions;
  }
}
