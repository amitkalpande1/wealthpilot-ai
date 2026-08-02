import {
  computeTaxNewRegime,
  computeTaxOldRegime,
  futureValue,
  monthsBetween,
  nextOccurrence,
  requiredMonthlySip,
  sipFutureValue,
  xirr,
} from './finance';

describe('finance math', () => {
  describe('xirr', () => {
    it('computes ~12% for a lumpsum doubling in ~6 years', () => {
      const result = xirr([
        { date: new Date('2020-01-01'), amount: -100000 },
        { date: new Date('2026-01-01'), amount: 200000 },
      ]);
      expect(result).not.toBeNull();
      expect(result!).toBeGreaterThan(11.5);
      expect(result!).toBeLessThan(12.5);
    });

    it('handles monthly SIP cashflows', () => {
      const flows = Array.from({ length: 24 }, (_, i) => ({
        date: new Date(2024, i, 5),
        amount: -10000,
      }));
      flows.push({ date: new Date(2026, 0, 5), amount: 270000 });
      const result = xirr(flows);
      expect(result).not.toBeNull();
      expect(result!).toBeGreaterThan(0);
      expect(result!).toBeLessThan(30);
    });

    it('returns null without both inflows and outflows', () => {
      expect(xirr([{ date: new Date(), amount: -100 }])).toBeNull();
      expect(
        xirr([
          { date: new Date('2024-01-01'), amount: -100 },
          { date: new Date('2025-01-01'), amount: -100 },
        ]),
      ).toBeNull();
    });
  });

  describe('sip & lumpsum projections', () => {
    it('futureValue compounds monthly', () => {
      expect(futureValue(100000, 12, 12)).toBeCloseTo(100000 * Math.pow(1.01, 12), 2);
    });

    it('sipFutureValue matches the annuity-due formula', () => {
      const fv = sipFutureValue(10000, 12, 120);
      expect(fv).toBeGreaterThan(2_200_000);
      expect(fv).toBeLessThan(2_400_000);
    });

    it('requiredMonthlySip returns 0 when existing corpus already covers target', () => {
      expect(requiredMonthlySip(100000, 200000, 10, 24)).toBe(0);
    });

    it('requiredMonthlySip round-trips through sipFutureValue', () => {
      const sip = requiredMonthlySip(1_000_000, 0, 10, 60);
      expect(sipFutureValue(sip, 10, 60)).toBeCloseTo(1_000_000, -2);
    });
  });

  describe('indian tax FY 2025-26', () => {
    it('new regime: zero tax up to 12L taxable (87A)', () => {
      expect(computeTaxNewRegime(1_275_000).total).toBe(0);
    });

    it('new regime: 25.2L gross', () => {
      const r = computeTaxNewRegime(2_520_000);
      // taxable 24.45L → slab tax 20000+40000+60000+80000+100000+13500 = 313500? recompute:
      // 4-8L:20000, 8-12L:40000, 12-16L:60000, 16-20L:80000, 20-24L:100000, 24-24.45L:13500 → 313500
      expect(r.taxableIncome).toBe(2_445_000);
      expect(r.tax).toBe(313_500);
      expect(r.total).toBe(Math.round(313_500 * 1.04));
    });

    it('old regime: rebate below 5L taxable', () => {
      expect(computeTaxOldRegime(500_000, 0).total).toBe(0);
    });

    it('old regime: 15L gross with 2L deductions', () => {
      const r = computeTaxOldRegime(1_500_000, 200_000);
      // taxable 1250000 → 12500 + 100000 + 75000 = 187500
      expect(r.taxableIncome).toBe(1_250_000);
      expect(r.tax).toBe(187_500);
    });
  });

  describe('dates', () => {
    it('monthsBetween is ~12 for a year', () => {
      expect(monthsBetween(new Date('2025-01-01'), new Date('2026-01-01'))).toBeCloseTo(12, 0);
    });

    it('nextOccurrence rolls into next month when day has passed', () => {
      const from = new Date(2026, 7, 20);
      const next = nextOccurrence(5, from);
      expect(next.getMonth()).toBe(8);
      expect(next.getDate()).toBe(5);
    });

    it('nextOccurrence stays in current month when day is ahead', () => {
      const from = new Date(2026, 7, 2);
      const next = nextOccurrence(15, from);
      expect(next.getMonth()).toBe(7);
      expect(next.getDate()).toBe(15);
    });
  });
});
