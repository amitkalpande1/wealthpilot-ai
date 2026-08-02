/**
 * Financial math helpers. All rates are annual percentages (e.g. 12 for 12%),
 * all amounts plain numbers in INR.
 */

export interface Cashflow {
  date: Date;
  amount: number; // negative = outflow (investment), positive = inflow (redemption/current value)
}

/** Months between two dates (fractional). */
export function monthsBetween(from: Date, to: Date): number {
  return (to.getTime() - from.getTime()) / (1000 * 60 * 60 * 24 * 30.4375);
}

/** Future value of a lumpsum after n months at annual rate. */
export function futureValue(principal: number, annualRatePct: number, months: number): number {
  const r = annualRatePct / 100 / 12;
  return principal * Math.pow(1 + r, months);
}

/** Future value of a monthly SIP after n months at annual rate (contributions at period start). */
export function sipFutureValue(monthly: number, annualRatePct: number, months: number): number {
  const r = annualRatePct / 100 / 12;
  if (r === 0) return monthly * months;
  return monthly * ((Math.pow(1 + r, months) - 1) / r) * (1 + r);
}

/** Monthly SIP required to reach target in n months, given existing corpus. */
export function requiredMonthlySip(
  target: number,
  existingCorpus: number,
  annualRatePct: number,
  months: number,
): number {
  if (months <= 0) return Math.max(0, target - existingCorpus);
  const fvExisting = futureValue(existingCorpus, annualRatePct, months);
  const gap = target - fvExisting;
  if (gap <= 0) return 0;
  const r = annualRatePct / 100 / 12;
  if (r === 0) return gap / months;
  return gap / (((Math.pow(1 + r, months) - 1) / r) * (1 + r));
}

/** XIRR via bisection on the NPV function. Returns annual % or null if it cannot converge. */
export function xirr(cashflows: Cashflow[]): number | null {
  if (cashflows.length < 2) return null;
  const hasNeg = cashflows.some((c) => c.amount < 0);
  const hasPos = cashflows.some((c) => c.amount > 0);
  if (!hasNeg || !hasPos) return null;

  const t0 = cashflows[0].date.getTime();
  const years = (d: Date) => (d.getTime() - t0) / (1000 * 60 * 60 * 24 * 365.25);
  const npv = (rate: number) =>
    cashflows.reduce((sum, c) => sum + c.amount / Math.pow(1 + rate, years(c.date)), 0);

  let lo = -0.99;
  let hi = 10;
  let fLo = npv(lo);
  const fHi = npv(hi);
  if (fLo * fHi > 0) return null;
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    const fMid = npv(mid);
    if (Math.abs(fMid) < 1e-7) return mid * 100;
    if (fLo * fMid < 0) {
      hi = mid;
    } else {
      lo = mid;
      fLo = fMid;
    }
  }
  return ((lo + hi) / 2) * 100;
}

/** Indian income tax, old regime FY 2025-26. `deductions` = total of 80C/80D/etc + standard deduction handled here. */
export function computeTaxOldRegime(grossIncome: number, deductions: number): TaxComputation {
  const standardDeduction = 50000;
  const taxable = Math.max(0, grossIncome - standardDeduction - deductions);
  let tax = 0;
  if (taxable > 1000000) tax += (taxable - 1000000) * 0.3;
  const slab2 = Math.min(taxable, 1000000);
  if (slab2 > 500000) tax += (slab2 - 500000) * 0.2;
  const slab1 = Math.min(taxable, 500000);
  if (slab1 > 250000) tax += (slab1 - 250000) * 0.05;
  if (taxable <= 500000) tax = 0; // 87A rebate
  const cess = tax * 0.04;
  return { taxableIncome: taxable, tax: Math.round(tax), cess: Math.round(cess), total: Math.round(tax + cess) };
}

/** Indian income tax, new regime FY 2025-26 (₹75k standard deduction, 87A rebate to ₹12L). */
export function computeTaxNewRegime(grossIncome: number): TaxComputation {
  const standardDeduction = 75000;
  const taxable = Math.max(0, grossIncome - standardDeduction);
  const slabs: Array<[number, number, number]> = [
    [0, 400000, 0],
    [400000, 800000, 0.05],
    [800000, 1200000, 0.1],
    [1200000, 1600000, 0.15],
    [1600000, 2000000, 0.2],
    [2000000, 2400000, 0.25],
    [2400000, Infinity, 0.3],
  ];
  let tax = 0;
  for (const [from, to, rate] of slabs) {
    if (taxable > from) tax += (Math.min(taxable, to) - from) * rate;
  }
  if (taxable <= 1200000) tax = 0; // 87A rebate
  const cess = tax * 0.04;
  return { taxableIncome: taxable, tax: Math.round(tax), cess: Math.round(cess), total: Math.round(tax + cess) };
}

export interface TaxComputation {
  taxableIncome: number;
  tax: number;
  cess: number;
  total: number;
}

/** Next occurrence of a day-of-month from a reference date. */
export function nextOccurrence(dayOfMonth: number, from = new Date()): Date {
  const d = new Date(from.getFullYear(), from.getMonth(), dayOfMonth);
  if (d <= from) return new Date(from.getFullYear(), from.getMonth() + 1, dayOfMonth);
  return d;
}

export const num = (v: unknown): number => (v === null || v === undefined ? 0 : Number(v));
