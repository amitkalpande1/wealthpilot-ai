/**
 * WealthPilot AI â€” Prisma seed script
 *
 * Seeds a realistic Indian household (Mehra family) plus a second family
 * (Sharma) for community/leaderboard features. Idempotent: wipes all tables
 * in dependency-safe order, then inserts fresh data. All amounts in INR.
 *
 * Run: npx prisma db seed   (configured as `ts-node prisma/seed.ts`)
 */

import {
  PrismaClient,
  Role,
  AccountType,
  Currency,
  InvestmentType,
  RiskLevel,
  TxnType,
  GoalType,
  InsuranceType,
  PremiumFrequency,
  LoanType,
  IncomeType,
  TaskPriority,
  TaskStatus,
  TaskCategory,
  Recurrence,
  AlertType,
  TaxRegime,
} from '@prisma/client';
import * as bcrypt from 'bcryptjs';

const prisma = new PrismaClient();

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Helpers â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

const PASSWORD_HASH = bcrypt.hashSync('Wealth@123', 10);

/** Deterministic pseudo-random generator (LCG) so re-seeding is reproducible. */
function makeRng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

const rng = makeRng(20260802);

/** base Â± pct variation (e.g. vary(1000, 0.10) => 900..1100), deterministic. */
function vary(base: number, pct: number): number {
  return Math.round(base * (1 + (rng() * 2 - 1) * pct));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round4(n: number): number {
  return Math.round(n * 10000) / 10000;
}

/** First given day of the month, n months before now. */
function monthsAgo(n: number, day = 1): Date {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth() - n, day);
}

function monthsFromNow(n: number, day = 1): Date {
  return monthsAgo(-n, day);
}

function daysFromNow(n: number): Date {
  const d = new Date();
  d.setDate(d.getDate() + n);
  d.setHours(9, 0, 0, 0);
  return d;
}

function daysAgo(n: number): Date {
  return daysFromNow(-n);
}

interface TxnSeed {
  type: TxnType;
  date: Date;
  amount: number;
  units?: number;
  nav?: number;
}

/**
 * Build n monthly BUY transactions summing exactly to `invested`, with NAV
 * rising (or falling) linearly so the position ends near `current`.
 * Returns units bought so Investment fields stay internally consistent.
 */
function makeMonthlyTxns(
  invested: number,
  current: number,
  nBuys: number,
  navStart = 100,
  buyDay = 5,
): { txns: TxnSeed[]; units: number; invested: number } {
  const base = Math.floor(invested / nBuys);
  const first = invested - base * (nBuys - 1); // first buy absorbs rounding remainder
  const navEnd = navStart * (current / invested);
  const txns: TxnSeed[] = [];
  let units = 0;
  for (let i = 0; i < nBuys; i++) {
    const nav = round4(navStart + ((navEnd - navStart) * i) / Math.max(nBuys - 1, 1));
    const amount = i === 0 ? first : base;
    const u = round4(amount / nav);
    units += u;
    txns.push({ type: TxnType.BUY, date: monthsAgo(nBuys - i, buyDay), amount, units: u, nav });
  }
  return { txns, units: round4(units), invested };
}

interface InvestmentSeed {
  userId: string;
  type: InvestmentType;
  name: string;
  fundHouse?: string;
  category?: string;
  units: number;
  avgBuyPrice: number;
  currentNav: number;
  investedAmount: number;
  currentValue: number;
  risk?: RiskLevel;
  expenseRatio?: number;
  interestRate?: number;
  startDate?: Date;
  maturityDate?: Date;
  targetAllocationPct?: number;
  notes?: string;
}

async function createInvestment(data: InvestmentSeed, txns: TxnSeed[]) {
  const inv = await prisma.investment.create({
    data: {
      userId: data.userId,
      type: data.type,
      name: data.name,
      fundHouse: data.fundHouse ?? null,
      category: data.category ?? null,
      units: data.units,
      avgBuyPrice: data.avgBuyPrice,
      currentNav: data.currentNav,
      investedAmount: data.investedAmount,
      currentValue: data.currentValue,
      risk: data.risk ?? RiskLevel.MODERATE,
      expenseRatio: data.expenseRatio ?? null,
      interestRate: data.interestRate ?? null,
      startDate: data.startDate ?? null,
      maturityDate: data.maturityDate ?? null,
      targetAllocationPct: data.targetAllocationPct ?? null,
      notes: data.notes ?? null,
    },
  });
  if (txns.length > 0) {
    await prisma.investmentTxn.createMany({
      data: txns.map((t) => ({
        investmentId: inv.id,
        type: t.type,
        date: t.date,
        amount: t.amount,
        units: t.units ?? null,
        nav: t.nav ?? null,
      })),
    });
  }
  return inv;
}

/** Mutual-fund/EPF/NPS/PPF style holding built from a monthly SIP history. */
async function createSipStyleInvestment(opts: {
  userId: string;
  type: InvestmentType;
  name: string;
  fundHouse?: string;
  category?: string;
  invested: number;
  current: number;
  nBuys: number;
  navStart?: number;
  buyDay?: number;
  risk?: RiskLevel;
  expenseRatio?: number;
  interestRate?: number;
  maturityDate?: Date;
  targetAllocationPct?: number;
}) {
  const { txns, units, invested } = makeMonthlyTxns(
    opts.invested,
    opts.current,
    opts.nBuys,
    opts.navStart ?? 100,
    opts.buyDay ?? 5,
  );
  return createInvestment(
    {
      userId: opts.userId,
      type: opts.type,
      name: opts.name,
      fundHouse: opts.fundHouse,
      category: opts.category,
      units,
      avgBuyPrice: round4(invested / units),
      currentNav: round4(opts.current / units),
      investedAmount: invested,
      currentValue: opts.current,
      risk: opts.risk,
      expenseRatio: opts.expenseRatio,
      interestRate: opts.interestRate,
      startDate: txns[0].date,
      maturityDate: opts.maturityDate,
      targetAllocationPct: opts.targetAllocationPct,
    },
    txns,
  );
}

/** Stock holding from explicit lot purchases. */
async function createStock(opts: {
  userId: string;
  name: string;
  current: number;
  buys: { units: number; price: number; mAgo: number }[];
  risk?: RiskLevel;
}) {
  const txns: TxnSeed[] = opts.buys.map((b) => ({
    type: TxnType.BUY,
    date: monthsAgo(b.mAgo, 12),
    amount: round2(b.units * b.price),
    units: b.units,
    nav: b.price,
  }));
  const units = opts.buys.reduce((s, b) => s + b.units, 0);
  const invested = round2(txns.reduce((s, t) => s + t.amount, 0));
  return createInvestment(
    {
      userId: opts.userId,
      type: InvestmentType.STOCK,
      name: opts.name,
      category: 'Equity - Direct',
      units,
      avgBuyPrice: round4(invested / units),
      currentNav: round4(opts.current / units),
      investedAmount: invested,
      currentValue: opts.current,
      risk: opts.risk ?? RiskLevel.HIGH,
      startDate: txns[0].date,
    },
    txns,
  );
}

/** Lump-sum holding (FD / SGB) with a single BUY transaction. */
async function createLumpInvestment(opts: {
  userId: string;
  type: InvestmentType;
  name: string;
  category?: string;
  fundHouse?: string;
  invested: number;
  current: number;
  units?: number;
  mAgoStart: number;
  interestRate?: number;
  maturityDate?: Date;
  risk?: RiskLevel;
  notes?: string;
}) {
  const units = opts.units ?? 1;
  const startDate = monthsAgo(opts.mAgoStart, 15);
  return createInvestment(
    {
      userId: opts.userId,
      type: opts.type,
      name: opts.name,
      category: opts.category,
      fundHouse: opts.fundHouse,
      units,
      avgBuyPrice: round4(opts.invested / units),
      currentNav: round4(opts.current / units),
      investedAmount: opts.invested,
      currentValue: opts.current,
      risk: opts.risk ?? RiskLevel.LOW,
      interestRate: opts.interestRate,
      startDate,
      maturityDate: opts.maturityDate,
      notes: opts.notes,
    },
    [
      {
        type: TxnType.BUY,
        date: startDate,
        amount: opts.invested,
        units,
        nav: round4(opts.invested / units),
      },
    ],
  );
}

/** Salary for the month `mAgo` months back, walking increments (8%) backwards. */
function salaryAt(mAgo: number, currentSalary: number, incrementMonth: number): number {
  let sal = currentSalary;
  const now = new Date();
  for (let k = 0; k < mAgo; k++) {
    const d = new Date(now.getFullYear(), now.getMonth() - k, 1);
    if (d.getMonth() + 1 === incrementMonth) sal = sal / 1.08;
  }
  return Math.round(sal);
}

const EXPENSE_SPLIT: [string, number][] = [
  ['Housing', 0.4],
  ['Food', 0.15],
  ['Transport', 0.08],
  ['Utilities', 0.07],
  ['Shopping', 0.1],
  ['Health', 0.05],
  ['Education', 0.08],
  ['Entertainment', 0.07],
];

/** 18 months of income + expense history ending last month. */
async function seedCashFlow(opts: {
  userId: string;
  monthlySalary: number;
  /** Currency of the monthly salary credits (bonuses/interest/dividends stay INR). */
  salaryCurrency?: Currency;
  annualBonus: number;
  incrementMonth: number;
  monthlyExpenses: number;
  interestBase: number;
  dividendBase: number;
}) {
  const incomes: {
    userId: string;
    type: IncomeType;
    amount: number;
    currency?: Currency;
    date: Date;
    description: string;
    taxable: boolean;
  }[] = [];
  const expenses: { userId: string; category: string; amount: number; date: Date; description: string }[] = [];

  for (let m = 18; m >= 1; m--) {
    const date = monthsAgo(m, 1);
    const monthNum = date.getMonth() + 1;

    // Salary (with ~8% jump at the increment month, walked backwards)
    incomes.push({
      userId: opts.userId,
      type: IncomeType.SALARY,
      amount: salaryAt(m, opts.monthlySalary, opts.incrementMonth),
      currency: opts.salaryCurrency,
      date: monthsAgo(m, 1),
      description: 'Monthly salary credit',
      taxable: true,
    });

    // Annual bonus every March
    if (monthNum === 3) {
      incomes.push({
        userId: opts.userId,
        type: IncomeType.BONUS,
        amount: opts.annualBonus,
        date: monthsAgo(m, 20),
        description: 'Annual performance bonus',
        taxable: true,
      });
    }

    // Quarterly savings interest
    if (m % 3 === 0) {
      incomes.push({
        userId: opts.userId,
        type: IncomeType.INTEREST,
        amount: vary(opts.interestBase, 0.15),
        date: monthsAgo(m, 28),
        description: 'Savings account interest',
        taxable: true,
      });
    }

    // Occasional dividends
    if (opts.dividendBase > 0 && m % 6 === 2) {
      incomes.push({
        userId: opts.userId,
        type: IncomeType.DIVIDEND,
        amount: vary(opts.dividendBase, 0.2),
        date: monthsAgo(m, 22),
        description: 'Equity dividend payout',
        taxable: true,
      });
    }

    // Expenses split across categories with Â±10% deterministic variation
    for (const [category, pct] of EXPENSE_SPLIT) {
      expenses.push({
        userId: opts.userId,
        category,
        amount: vary(opts.monthlyExpenses * pct, 0.1),
        date: monthsAgo(m, 6),
        description: `${category} spend`,
      });
    }
  }

  await prisma.incomeRecord.createMany({ data: incomes });
  await prisma.expenseRecord.createMany({ data: expenses });
}

/**
 * 24 monthly net-worth snapshots (1st of month), asset classes scaled up
 * linearly to today's values, loan outstanding amortising down.
 */
async function seedSnapshots(opts: {
  userId: string;
  latestAssets: Record<string, number>; // cash, mutualFunds, stocks, gold, fd, epf, nps, ppf
  loanStart: number;
  loanEnd: number;
  assetStartFactor: number; // e.g. 0.72 => assets were 72% of today's, 24 months ago
}) {
  const rows: { userId: string; date: Date; netWorth: number; breakdown: Record<string, number> }[] = [];
  for (let i = 0; i < 24; i++) {
    const t = i / 23; // 0 = oldest, 1 = current month
    const f = opts.assetStartFactor + (1 - opts.assetStartFactor) * t;
    const wiggle = i === 23 ? 1 : 1 + (rng() * 2 - 1) * 0.015; // latest month exact
    const breakdown: Record<string, number> = {};
    let assets = 0;
    for (const [key, latest] of Object.entries(opts.latestAssets)) {
      const val = Math.round(latest * f * wiggle);
      breakdown[key] = val;
      assets += val;
    }
    const loans = Math.round(opts.loanStart + (opts.loanEnd - opts.loanStart) * t);
    breakdown.loans = loans;
    rows.push({
      userId: opts.userId,
      date: monthsAgo(23 - i, 1),
      netWorth: assets - loans,
      breakdown,
    });
  }
  await prisma.netWorthSnapshot.createMany({ data: rows });
}

// â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€ Main â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€â”€

async function main() {
  console.log('Seeding WealthPilot AI database...');

  // ---- 0. Wipe everything (dependency-safe order) ----
  await prisma.auditLog.deleteMany();
  await prisma.session.deleteMany();
  await prisma.notification.deleteMany();
  await prisma.task.deleteMany();
  await prisma.document.deleteMany();
  await prisma.netWorthSnapshot.deleteMany();
  await prisma.challengeEntry.deleteMany();
  await prisma.insuranceClaim.deleteMany();
  await prisma.insurance.deleteMany();
  await prisma.sip.deleteMany();
  await prisma.investmentTxn.deleteMany();
  await prisma.investment.deleteMany();
  await prisma.loan.deleteMany();
  await prisma.incomeRecord.deleteMany();
  await prisma.expenseRecord.deleteMany();
  await prisma.taxProfile.deleteMany();
  await prisma.goal.deleteMany();
  await prisma.bankAccount.deleteMany();
  await prisma.fxRate.deleteMany();
  await prisma.featureFlag.deleteMany();
  await prisma.user.deleteMany();
  await prisma.family.deleteMany();

  // ---- 1. Families & users ----
  const mehra = await prisma.family.create({ data: { name: 'Mehra Family' } });
  const sharma = await prisma.family.create({ data: { name: 'Sharma Family' } });

  const arjun = await prisma.user.create({
    data: {
      email: 'arjun@wealthpilot.demo',
      name: 'Arjun Mehra',
      passwordHash: PASSWORD_HASH,
      role: Role.ADMIN,
      familyId: mehra.id,
      dateOfBirth: new Date(1992, 2, 15), // 1992-03-15
      phone: '+91-9876543210',
      monthlySalary: 8000, // AED (â‰ˆ â‚¹1.9L at 23.7)
      salaryCurrency: Currency.AED,
      annualBonus: 300000,
      incrementMonth: 4,
      retirementAge: 58,
      currentAge: 34,
      monthlyExpenses: 95000,
      riskProfile: RiskLevel.MODERATE,
      emergencyFundTarget: 570000,
    },
  });

  const meera = await prisma.user.create({
    data: {
      email: 'meera@wealthpilot.demo',
      name: 'Meera Mehra',
      passwordHash: PASSWORD_HASH,
      role: Role.MEMBER,
      familyId: mehra.id,
      dateOfBirth: new Date(1994, 6, 22), // 1994-07-22
      phone: '+91-9876543211',
      monthlySalary: 140000,
      annualBonus: 150000,
      incrementMonth: 4,
      retirementAge: 60,
      currentAge: 32,
      monthlyExpenses: 60000,
      riskProfile: RiskLevel.MODERATE,
      emergencyFundTarget: 360000,
    },
  });

  const rohan = await prisma.user.create({
    data: {
      email: 'rohan@wealthpilot.demo',
      name: 'Rohan Sharma',
      passwordHash: PASSWORD_HASH,
      role: Role.ADMIN,
      familyId: sharma.id,
      dateOfBirth: new Date(1990, 10, 5),
      monthlySalary: 95000,
      annualBonus: 80000,
      incrementMonth: 4,
      retirementAge: 60,
      currentAge: 35,
      monthlyExpenses: 55000,
      riskProfile: RiskLevel.MODERATE,
      emergencyFundTarget: 330000,
    },
  });

  const neha = await prisma.user.create({
    data: {
      email: 'neha@wealthpilot.demo',
      name: 'Neha Sharma',
      passwordHash: PASSWORD_HASH,
      role: Role.MEMBER,
      familyId: sharma.id,
      dateOfBirth: new Date(1992, 4, 18),
      monthlySalary: 72000,
      annualBonus: 50000,
      incrementMonth: 4,
      retirementAge: 60,
      currentAge: 34,
      monthlyExpenses: 40000,
      riskProfile: RiskLevel.LOW,
      emergencyFundTarget: 240000,
    },
  });

  // ---- 2. Bank accounts ----
  await prisma.bankAccount.createMany({
    data: [
      {
        userId: arjun.id,
        bankName: 'HDFC Bank',
        accountType: AccountType.SALARY,
        accountNumber: 'XXXX4321',
        balance: 285000,
        interestRate: 3.0,
        isSalaryAccount: false,
        isPrimary: true,
        nominee: 'Meera Mehra',
        minBalance: 10000,
        interestEarnedFy: 6200,
      },
      {
        userId: arjun.id,
        bankName: 'Emirates NBD',
        accountType: AccountType.SALARY,
        accountNumber: 'XXXX1177',
        currency: Currency.AED,
        balance: 42000, // AED
        interestRate: 0.5,
        isSalaryAccount: true,
        nominee: 'Meera Mehra',
      },
      {
        userId: arjun.id,
        bankName: 'ICICI Bank',
        accountType: AccountType.SAVINGS,
        accountNumber: 'XXXX8810',
        balance: 450000,
        interestRate: 3.5,
        nominee: 'Meera Mehra',
        interestEarnedFy: 9800,
      },
      {
        userId: arjun.id,
        bankName: 'Axis Bank',
        accountType: AccountType.SAVINGS,
        accountNumber: 'XXXX2245',
        balance: 65000, // intentionally close to minBalance -> low-balance logic
        interestRate: 3.0,
        minBalance: 25000,
        interestEarnedFy: 2500,
      },
      {
        userId: meera.id,
        bankName: 'Kotak Mahindra Bank',
        accountType: AccountType.SALARY,
        accountNumber: 'XXXX7734',
        balance: 195000,
        interestRate: 4.0,
        isSalaryAccount: true,
        isPrimary: true,
        interestEarnedFy: 5400,
      },
      {
        userId: meera.id,
        bankName: 'State Bank of India',
        accountType: AccountType.SAVINGS,
        accountNumber: 'XXXX9012',
        balance: 320000,
        interestRate: 2.7,
        nominee: 'Arjun Mehra',
        interestEarnedFy: 4400,
      },
      {
        userId: rohan.id,
        bankName: 'HDFC Bank',
        accountType: AccountType.SAVINGS,
        accountNumber: 'XXXX5566',
        balance: 145000,
        interestRate: 3.0,
        isSalaryAccount: true,
        isPrimary: true,
        interestEarnedFy: 3100,
      },
    ],
  });

  // ---- 3. Investments (with monthly BUY histories for XIRR) ----

  // Arjun
  const arjunPpfas = await createSipStyleInvestment({
    userId: arjun.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'Parag Parikh Flexi Cap Fund',
    fundHouse: 'PPFAS',
    category: 'Flexi Cap',
    invested: 720000,
    current: 845000,
    nBuys: 24,
    navStart: 62,
    risk: RiskLevel.HIGH,
    expenseRatio: 0.63,
    targetAllocationPct: 30,
  });
  const arjunUti = await createSipStyleInvestment({
    userId: arjun.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'UTI Nifty 50 Index Fund',
    fundHouse: 'UTI',
    category: 'Index - Large Cap',
    invested: 360000,
    current: 415000,
    nBuys: 24,
    navStart: 130,
    buyDay: 10,
    risk: RiskLevel.HIGH,
    expenseRatio: 0.2,
    targetAllocationPct: 20,
  });
  const arjunElss = await createSipStyleInvestment({
    userId: arjun.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'Mirae Asset ELSS Tax Saver',
    fundHouse: 'Mirae Asset',
    category: 'ELSS',
    invested: 150000,
    current: 168000,
    nBuys: 12,
    navStart: 40,
    buyDay: 15,
    risk: RiskLevel.HIGH,
    expenseRatio: 0.58,
  });
  await createStock({
    userId: arjun.id,
    name: 'HDFC Bank',
    current: 42500,
    buys: [
      { units: 15, price: 1500, mAgo: 20 },
      { units: 10, price: 1550, mAgo: 9 },
    ],
  });
  await createStock({
    userId: arjun.id,
    name: 'Reliance Industries',
    current: 78600,
    buys: [
      { units: 20, price: 2380, mAgo: 26 },
      { units: 10, price: 2440, mAgo: 14 },
    ],
  });
  await createLumpInvestment({
    userId: arjun.id,
    type: InvestmentType.GOLD,
    name: 'SGB 2028 Tranche',
    category: 'Sovereign Gold Bond',
    invested: 240000,
    current: 315000,
    units: 48,
    mAgoStart: 30,
    interestRate: 2.5,
    maturityDate: new Date(2028, 10, 15), // 2028-11-15
    risk: RiskLevel.MODERATE,
  });
  const arjunEpf = await createSipStyleInvestment({
    userId: arjun.id,
    type: InvestmentType.EPF,
    name: 'EPF Account',
    category: 'Retirement - Debt',
    invested: 680000,
    current: 745000,
    nBuys: 24,
    navStart: 100,
    buyDay: 1,
    risk: RiskLevel.LOW,
    interestRate: 8.25,
  });
  const arjunNps = await createSipStyleInvestment({
    userId: arjun.id,
    type: InvestmentType.NPS,
    name: 'NPS Tier 1',
    category: 'Retirement - Hybrid',
    invested: 260000,
    current: 298000,
    nBuys: 26,
    navStart: 35,
    buyDay: 1,
    risk: RiskLevel.MODERATE,
  });
  await createSipStyleInvestment({
    userId: arjun.id,
    type: InvestmentType.PPF,
    name: 'PPF Account',
    category: 'Retirement - Debt',
    invested: 390000,
    current: 445000,
    nBuys: 24,
    navStart: 100,
    buyDay: 3,
    risk: RiskLevel.LOW,
    interestRate: 7.1,
    maturityDate: new Date(2033, 3, 1), // 2033-04-01
  });
  await createLumpInvestment({
    userId: arjun.id,
    type: InvestmentType.FIXED_DEPOSIT,
    name: 'HDFC FD',
    category: 'Fixed Deposit',
    fundHouse: 'HDFC Bank',
    invested: 300000,
    current: 318000,
    mAgoStart: 10,
    interestRate: 7.1,
    maturityDate: daysFromNow(75), // near-term -> FD maturity alert fires
    notes: 'Matures soon - decide reinvestment',
  });

  // Meera
  const meeraAxis = await createSipStyleInvestment({
    userId: meera.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'Axis Bluechip Fund',
    fundHouse: 'Axis',
    category: 'Large Cap',
    invested: 432000,
    current: 471000,
    nBuys: 24,
    navStart: 48,
    risk: RiskLevel.HIGH,
    expenseRatio: 0.66,
    targetAllocationPct: 35,
  });
  const meeraBaf = await createSipStyleInvestment({
    userId: meera.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'HDFC Balanced Advantage',
    fundHouse: 'HDFC',
    category: 'Balanced Advantage',
    invested: 240000,
    current: 262000,
    nBuys: 24,
    navStart: 300,
    buyDay: 12,
    risk: RiskLevel.MODERATE,
    expenseRatio: 0.75,
  });
  const meeraSmallCap = await createSipStyleInvestment({
    userId: meera.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'Quant Small Cap Fund',
    fundHouse: 'Quant',
    category: 'Small Cap',
    invested: 180000,
    current: 176000, // slightly negative -> underperformer logic
    nBuys: 24,
    navStart: 210,
    buyDay: 20,
    risk: RiskLevel.VERY_HIGH,
    expenseRatio: 0.62,
  });
  await createStock({
    userId: meera.id,
    name: 'TCS',
    current: 55800,
    buys: [
      { units: 10, price: 3450, mAgo: 18 },
      { units: 5, price: 3500, mAgo: 7 },
    ],
  });
  await createSipStyleInvestment({
    userId: meera.id,
    type: InvestmentType.GOLD,
    name: 'Nippon Gold ETF',
    fundHouse: 'Nippon India',
    category: 'Gold ETF',
    invested: 120000,
    current: 152000,
    nBuys: 12,
    navStart: 55,
    buyDay: 8,
    risk: RiskLevel.MODERATE,
  });
  await createSipStyleInvestment({
    userId: meera.id,
    type: InvestmentType.EPF,
    name: 'EPF Account',
    category: 'Retirement - Debt',
    invested: 420000,
    current: 462000,
    nBuys: 24,
    navStart: 100,
    buyDay: 1,
    risk: RiskLevel.LOW,
    interestRate: 8.25,
  });
  await createLumpInvestment({
    userId: meera.id,
    type: InvestmentType.FIXED_DEPOSIT,
    name: 'Kotak FD',
    category: 'Fixed Deposit',
    fundHouse: 'Kotak Mahindra Bank',
    invested: 200000,
    current: 209000,
    mAgoStart: 8,
    interestRate: 7.0,
    maturityDate: monthsFromNow(5, 20),
  });

  // Sharma family (modest holdings for benchmarks)
  await createSipStyleInvestment({
    userId: rohan.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'SBI Bluechip Fund',
    fundHouse: 'SBI',
    category: 'Large Cap',
    invested: 180000,
    current: 198000,
    nBuys: 18,
    navStart: 70,
    risk: RiskLevel.HIGH,
    expenseRatio: 0.8,
  });
  await createSipStyleInvestment({
    userId: neha.id,
    type: InvestmentType.MUTUAL_FUND,
    name: 'HDFC Index Fund Nifty 50',
    fundHouse: 'HDFC',
    category: 'Index - Large Cap',
    invested: 96000,
    current: 104000,
    nBuys: 12,
    navStart: 180,
    buyDay: 10,
    risk: RiskLevel.HIGH,
    expenseRatio: 0.2,
  });

  // ---- 4. SIPs (active, linked to matching investments) ----
  await prisma.sip.createMany({
    data: [
      {
        userId: arjun.id,
        investmentId: arjunPpfas.id,
        name: 'Parag Parikh Flexi Cap SIP',
        amount: 30000,
        dayOfMonth: 5,
        stepUpPct: 10,
        startDate: monthsAgo(24, 5),
      },
      {
        userId: arjun.id,
        investmentId: arjunUti.id,
        name: 'UTI Nifty 50 Index SIP',
        amount: 15000,
        dayOfMonth: 10,
        startDate: monthsAgo(24, 10),
      },
      {
        userId: arjun.id,
        investmentId: arjunElss.id,
        name: 'Mirae ELSS SIP',
        amount: 12500,
        dayOfMonth: 15,
        startDate: monthsAgo(12, 15),
      },
      {
        userId: arjun.id,
        investmentId: arjunNps.id,
        name: 'NPS Monthly Contribution',
        amount: 8000,
        dayOfMonth: 1,
        startDate: monthsAgo(26, 1),
      },
      {
        userId: meera.id,
        investmentId: meeraAxis.id,
        name: 'Axis Bluechip SIP',
        amount: 18000,
        dayOfMonth: 5,
        startDate: monthsAgo(24, 5),
      },
      {
        userId: meera.id,
        investmentId: meeraBaf.id,
        name: 'HDFC Balanced Advantage SIP',
        amount: 10000,
        dayOfMonth: 12,
        startDate: monthsAgo(24, 12),
      },
      {
        userId: meera.id,
        investmentId: meeraSmallCap.id,
        name: 'Quant Small Cap SIP',
        amount: 7500,
        dayOfMonth: 20,
        startDate: monthsAgo(24, 20),
      },
    ],
  });

  // ---- 5. Goals ----
  await prisma.goal.create({
    data: {
      familyId: mehra.id,
      userId: null,
      type: GoalType.HOME_PURCHASE,
      name: 'Home Purchase',
      targetAmount: 8000000,
      currentAmount: 2100000,
      monthlyContribution: 45000,
      expectedReturnPct: 11,
      targetDate: new Date(2031, 2, 31), // 2031-03-31
    },
  });
  await prisma.goal.createMany({
    data: [
      {
        userId: arjun.id,
        type: GoalType.RETIREMENT,
        name: 'Retirement',
        targetAmount: 60000000,
        currentAmount: 1783000,
        monthlyContribution: 53000,
        expectedReturnPct: 11,
        targetDate: new Date(2050, 2, 31),
      },
      {
        userId: arjun.id,
        type: GoalType.EMERGENCY_FUND,
        name: 'Emergency Fund',
        targetAmount: 570000,
        currentAmount: 285000,
        monthlyContribution: 15000,
        expectedReturnPct: 6,
        targetDate: new Date(2027, 7, 1), // 2027-08-01
      },
      {
        userId: arjun.id,
        type: GoalType.CHILD_EDUCATION,
        name: "Aarav's Education",
        targetAmount: 5000000,
        currentAmount: 480000,
        monthlyContribution: 20000,
        expectedReturnPct: 10.5,
        targetDate: new Date(2040, 5, 1), // 2040-06-01
      },
      {
        userId: meera.id,
        type: GoalType.VACATION,
        name: 'Vacation Europe',
        targetAmount: 600000,
        currentAmount: 220000,
        monthlyContribution: 15000,
        expectedReturnPct: 8,
        targetDate: new Date(2027, 4, 1), // 2027-05-01
      },
      {
        userId: meera.id,
        type: GoalType.VEHICLE,
        name: 'Car Upgrade',
        targetAmount: 1500000,
        currentAmount: 350000,
        monthlyContribution: 12000,
        expectedReturnPct: 8,
        targetDate: new Date(2028, 11, 1), // 2028-12-01
      },
    ],
  });

  // ---- 6. Insurance (+ one settled claim) ----
  const healthRenewal = daysFromNow(40); // renewal alert fires (~40 days out)
  await prisma.insurance.create({
    data: {
      userId: arjun.id,
      type: InsuranceType.HEALTH,
      provider: 'HDFC Ergo',
      policyNumber: 'HE-FF-2023-118842',
      coverageAmount: 1000000,
      premium: 28500,
      premiumFrequency: PremiumFrequency.YEARLY,
      startDate: new Date(healthRenewal.getFullYear() - 1, healthRenewal.getMonth(), healthRenewal.getDate()),
      renewalDate: healthRenewal,
      nominee: 'Meera Mehra',
      reminderDays: 45,
    },
  });
  const termRenewal = monthsFromNow(7, 10);
  await prisma.insurance.create({
    data: {
      userId: arjun.id,
      type: InsuranceType.TERM,
      provider: 'Max Life',
      policyNumber: 'ML-TERM-2021-77120',
      coverageAmount: 20000000,
      premium: 32000,
      premiumFrequency: PremiumFrequency.YEARLY,
      startDate: new Date(2021, 8, 10),
      renewalDate: termRenewal,
      nominee: 'Meera Mehra',
    },
  });
  const vehicleRenewal = monthsFromNow(4, 5);
  const vehiclePolicy = await prisma.insurance.create({
    data: {
      userId: arjun.id,
      type: InsuranceType.VEHICLE,
      provider: 'ICICI Lombard',
      policyNumber: 'IL-CAR-2024-30991',
      coverageAmount: 800000,
      premium: 14200,
      premiumFrequency: PremiumFrequency.YEARLY,
      startDate: new Date(vehicleRenewal.getFullYear() - 1, vehicleRenewal.getMonth(), vehicleRenewal.getDate()),
      renewalDate: vehicleRenewal,
      nominee: 'Meera Mehra',
    },
  });
  await prisma.insuranceClaim.create({
    data: {
      insuranceId: vehiclePolicy.id,
      date: monthsAgo(11, 18),
      amount: 22000,
      status: 'SETTLED',
      description: 'Windshield replacement',
    },
  });
  await prisma.insurance.createMany({
    data: [
      {
        userId: meera.id,
        type: InsuranceType.HEALTH,
        provider: 'Star Health',
        policyNumber: 'SH-IND-2022-55214',
        coverageAmount: 500000,
        premium: 16800,
        premiumFrequency: PremiumFrequency.YEARLY,
        startDate: monthsAgo(9, 12),
        renewalDate: monthsFromNow(3, 12),
        nominee: 'Arjun Mehra',
      },
      {
        userId: meera.id,
        type: InsuranceType.LIFE,
        provider: 'LIC',
        policyNumber: 'LIC-END-2019-884521',
        coverageAmount: 2500000,
        premium: 48000,
        premiumFrequency: PremiumFrequency.YEARLY,
        startDate: new Date(2019, 5, 15),
        renewalDate: monthsFromNow(2, 15),
        nominee: 'Arjun Mehra',
      },
    ],
  });

  // ---- 7. Loans ----
  await prisma.loan.createMany({
    data: [
      {
        userId: arjun.id,
        type: LoanType.HOME,
        lender: 'HDFC Bank',
        principal: 4500000,
        outstanding: 3280000,
        emi: 42500,
        interestRate: 8.6,
        startDate: new Date(2021, 5, 1), // 2021-06-01
        endDate: new Date(2041, 5, 1), // 2041-06-01
      },
      {
        userId: arjun.id,
        type: LoanType.CREDIT_CARD,
        lender: 'HDFC Regalia',
        principal: 0,
        outstanding: 68000,
        emi: 0,
        interestRate: 42,
        startDate: monthsAgo(48, 1),
        creditLimit: 500000,
        billDay: 18,
        dueDay: 6,
      },
      {
        userId: meera.id,
        type: LoanType.CREDIT_CARD,
        lender: 'Kotak Mahindra Bank',
        principal: 0,
        outstanding: 22000,
        emi: 0,
        interestRate: 40,
        startDate: monthsAgo(30, 1),
        creditLimit: 300000,
        billDay: 12,
        dueDay: 30,
      },
    ],
  });

  // ---- 8. Income / expense history (18 months, ending last month) ----
  await seedCashFlow({
    userId: arjun.id,
    monthlySalary: 8000, // AED
    salaryCurrency: Currency.AED,
    annualBonus: 300000,
    incrementMonth: 4,
    monthlyExpenses: 95000,
    interestBase: 4600,
    dividendBase: 1800,
  });
  await seedCashFlow({
    userId: meera.id,
    monthlySalary: 140000,
    annualBonus: 150000,
    incrementMonth: 4,
    monthlyExpenses: 60000,
    interestBase: 2400,
    dividendBase: 900,
  });

  // Sharma family: a few records only
  await prisma.incomeRecord.createMany({
    data: [1, 2, 3].map((m) => ({
      userId: rohan.id,
      type: IncomeType.SALARY,
      amount: 95000,
      date: monthsAgo(m, 1),
      description: 'Monthly salary credit',
      taxable: true,
    })),
  });
  await prisma.expenseRecord.createMany({
    data: [1, 2, 3].flatMap((m) => [
      { userId: rohan.id, category: 'Housing', amount: vary(22000, 0.1), date: monthsAgo(m, 6), description: 'Rent' },
      { userId: rohan.id, category: 'Food', amount: vary(14000, 0.1), date: monthsAgo(m, 6), description: 'Groceries' },
      { userId: neha.id, category: 'Shopping', amount: vary(8000, 0.1), date: monthsAgo(m, 10), description: 'Shopping' },
    ]),
  });

  // ---- 9. Tax profiles (FY 2025-26) ----
  await prisma.taxProfile.createMany({
    data: [
      {
        userId: arjun.id,
        financialYear: '2025-26',
        regime: TaxRegime.NEW,
        grossSalary: 2520000,
        savingsInterest: 18500,
        dividendIncome: 6200,
        capitalGains: 45000,
        deductions: { '80C': 150000, '80D': 28500, '80CCD(1B)': 50000 },
        tdsDeducted: 264000,
        advanceTaxPaid: 20000,
        itrFiled: false,
      },
      {
        userId: meera.id,
        financialYear: '2025-26',
        regime: TaxRegime.NEW,
        grossSalary: 1830000,
        savingsInterest: 9800,
        deductions: { '80C': 150000, '80D': 16800 },
        tdsDeducted: 148000,
        itrFiled: false,
      },
    ],
  });

  // ---- 10. Net-worth snapshots (24 months each) ----
  // Latest month matches computed holdings: investments current + bank - loans.
  await seedSnapshots({
    userId: arjun.id,
    latestAssets: {
      cash: 800000, // 285000 + 450000 + 65000
      mutualFunds: 1428000, // 845000 + 415000 + 168000
      stocks: 121100, // 42500 + 78600
      gold: 315000,
      fd: 318000,
      epf: 745000,
      nps: 298000,
      ppf: 445000,
    },
    loanStart: 3760000, // home loan amortising + credit card
    loanEnd: 3348000, // 3280000 + 68000
    assetStartFactor: 0.88, // assets grew from ~3.93M to ~4.47M
  });
  await seedSnapshots({
    userId: meera.id,
    latestAssets: {
      cash: 515000, // 195000 + 320000
      mutualFunds: 909000, // 471000 + 262000 + 176000
      stocks: 55800,
      gold: 152000,
      fd: 209000,
      epf: 462000,
      nps: 0,
      ppf: 0,
    },
    loanStart: 18000,
    loanEnd: 22000,
    assetStartFactor: 0.66, // ~1.5M growing to ~2.3M
  });

  // ---- 11. Tasks ----
  const itrTask = await prisma.task.create({
    data: {
      userId: arjun.id,
      title: 'File ITR FY 2025-26',
      description: 'File income tax return before the due date.',
      category: TaskCategory.TAX,
      priority: TaskPriority.HIGH,
      status: TaskStatus.PENDING,
      dueDate: new Date(2026, 8, 15), // 2026-09-15
      reminderAt: new Date(2026, 8, 1),
      recurrence: Recurrence.YEARLY,
    },
  });
  await prisma.task.createMany({
    data: [
      {
        userId: arjun.id,
        parentId: itrTask.id,
        title: 'Collect Form 16',
        category: TaskCategory.TAX,
        priority: TaskPriority.MEDIUM,
        dueDate: new Date(2026, 6, 31),
      },
      {
        userId: arjun.id,
        parentId: itrTask.id,
        title: 'Verify 26AS',
        category: TaskCategory.TAX,
        priority: TaskPriority.MEDIUM,
        dueDate: new Date(2026, 7, 20),
      },
      {
        userId: arjun.id,
        parentId: itrTask.id,
        title: 'Submit ITR',
        category: TaskCategory.TAX,
        priority: TaskPriority.HIGH,
        dueDate: new Date(2026, 8, 15),
      },
      {
        userId: arjun.id,
        title: 'Review term insurance nominee',
        description: 'Confirm nominee details on the Max Life term policy.',
        category: TaskCategory.INSURANCE,
        priority: TaskPriority.MEDIUM,
        dueDate: daysFromNow(21),
      },
      {
        userId: arjun.id,
        title: 'Increase emergency fund SIP',
        description: 'Emergency fund at 50% of target - step up monthly transfer to reach 570000 sooner.',
        category: TaskCategory.GOAL,
        priority: TaskPriority.HIGH,
        aiGenerated: true,
        dueDate: daysFromNow(14),
      },
      {
        userId: arjun.id,
        title: 'Review portfolio allocation',
        description: 'Quarterly review of equity/debt/gold allocation vs targets.',
        category: TaskCategory.REVIEW,
        priority: TaskPriority.MEDIUM,
        recurrence: Recurrence.QUARTERLY,
        dueDate: daysFromNow(30),
      },
      {
        userId: arjun.id,
        title: 'Renew vehicle insurance',
        category: TaskCategory.INSURANCE,
        priority: TaskPriority.HIGH,
        status: TaskStatus.COMPLETED,
        completedAt: monthsAgo(1, 20),
        dueDate: monthsAgo(1, 25),
      },
      {
        userId: meera.id,
        title: 'Update bank nominee',
        description: 'Add nominee to Kotak salary account.',
        category: TaskCategory.BANKING,
        priority: TaskPriority.MEDIUM,
        dueDate: daysFromNow(20),
      },
      {
        userId: meera.id,
        title: 'Invest annual bonus',
        description: 'Deploy bonus into Axis Bluechip / index fund per allocation plan.',
        category: TaskCategory.INVESTMENT,
        priority: TaskPriority.HIGH,
        aiGenerated: true,
        dueDate: daysFromNow(10),
      },
      {
        userId: meera.id,
        title: 'Compare health top-up plans',
        description: 'Evaluate super top-up options above the Star Health base cover.',
        category: TaskCategory.INSURANCE,
        priority: TaskPriority.MEDIUM,
        status: TaskStatus.IN_PROGRESS,
        dueDate: daysFromNow(25),
      },
    ],
  });

  // ---- 12. Notifications (spread over the last 2 weeks) ----
  await prisma.notification.createMany({
    data: [
      {
        userId: arjun.id,
        type: AlertType.SALARY_CREDITED,
        title: 'Salary credited',
        message: 'INR 1,85,000 credited to HDFC Bank salary account (XXXX4321).',
        read: true,
        sentAt: daysAgo(1),
        createdAt: daysAgo(1),
      },
      {
        userId: arjun.id,
        type: AlertType.INSURANCE_RENEWAL,
        title: 'Health insurance renewal due',
        message: 'HDFC Ergo family floater (HE-FF-2023-118842) renews in about 40 days. Premium: INR 28,500.',
        read: false,
        sentAt: daysAgo(2),
        createdAt: daysAgo(2),
      },
      {
        userId: arjun.id,
        type: AlertType.SIP_UPCOMING,
        title: 'SIP due soon',
        message: 'Parag Parikh Flexi Cap SIP of INR 30,000 will be debited on the 5th.',
        read: false,
        sentAt: daysAgo(3),
        createdAt: daysAgo(3),
      },
      {
        userId: arjun.id,
        type: AlertType.TAX_DUE,
        title: 'Advance tax installment',
        message: 'Next advance tax installment is approaching. Paid so far: INR 20,000.',
        read: false,
        sentAt: daysAgo(5),
        createdAt: daysAgo(5),
      },
      {
        userId: arjun.id,
        type: AlertType.FD_MATURITY,
        title: 'FD maturing soon',
        message: 'HDFC FD of INR 3,00,000 matures in about 75 days. Plan reinvestment.',
        read: false,
        sentAt: daysAgo(7),
        createdAt: daysAgo(7),
      },
      {
        userId: arjun.id,
        type: AlertType.GOAL_DELAYED,
        title: 'Emergency fund goal behind schedule',
        message: 'Emergency Fund is at 50% with 12 months to target date. Consider raising contributions.',
        read: true,
        sentAt: daysAgo(10),
        createdAt: daysAgo(10),
      },
      {
        userId: arjun.id,
        type: AlertType.LOW_BALANCE,
        title: 'Axis account near minimum balance',
        message: 'Axis Bank savings (XXXX2245) balance INR 65,000 is close to the INR 25,000 minimum after upcoming debits.',
        read: false,
        sentAt: daysAgo(12),
        createdAt: daysAgo(12),
      },
      {
        userId: meera.id,
        type: AlertType.SALARY_CREDITED,
        title: 'Salary credited',
        message: 'INR 1,40,000 credited to Kotak salary account (XXXX7734).',
        read: true,
        sentAt: daysAgo(1),
        createdAt: daysAgo(1),
      },
      {
        userId: meera.id,
        type: AlertType.FUND_UNDERPERFORMING,
        title: 'Fund underperforming',
        message: 'Quant Small Cap Fund is below invested value (-2.2%). Review against category peers.',
        read: false,
        sentAt: daysAgo(4),
        createdAt: daysAgo(4),
      },
      {
        userId: meera.id,
        type: AlertType.INSURANCE_RENEWAL,
        title: 'LIC premium due',
        message: 'LIC endowment policy premium of INR 48,000 due in about 2 months.',
        read: false,
        sentAt: daysAgo(8),
        createdAt: daysAgo(8),
      },
      {
        userId: meera.id,
        type: AlertType.SIP_UPCOMING,
        title: 'SIP due soon',
        message: 'Axis Bluechip SIP of INR 18,000 will be debited on the 5th.',
        read: false,
        sentAt: daysAgo(13),
        createdAt: daysAgo(13),
      },
    ],
  });

  // ---- 13. Community challenges ----
  await prisma.challengeEntry.createMany({
    data: [
      { familyId: mehra.id, challenge: 'SAVINGS_STREAK', streak: 7 },
      { familyId: sharma.id, challenge: 'SAVINGS_STREAK', streak: 4 },
      { familyId: mehra.id, challenge: 'INVESTMENT_STREAK', streak: 12 },
      { familyId: sharma.id, challenge: 'INVESTMENT_STREAK', streak: 6 },
    ],
  });

  // ---- 14. FX rates (conversion to the INR reporting currency) ----
  await prisma.fxRate.createMany({
    data: [
      { code: Currency.AED, toInr: 23.7 },
      { code: Currency.USD, toInr: 87.0 },
    ],
  });

  // ---- 15. Feature flags ----
  await prisma.featureFlag.createMany({
    data: [
      { key: 'community_leaderboard', enabled: true },
      { key: 'ai_advisor', enabled: true },
      { key: 'push_notifications', enabled: false },
    ],
  });

  // ---- 16. Summary ----
  const [
    families,
    users,
    bankAccounts,
    investments,
    investmentTxns,
    sips,
    goals,
    insurances,
    claims,
    loans,
    incomes,
    expenses,
    taxProfiles,
    snapshots,
    tasks,
    notifications,
    challenges,
    featureFlags,
  ] = await Promise.all([
    prisma.family.count(),
    prisma.user.count(),
    prisma.bankAccount.count(),
    prisma.investment.count(),
    prisma.investmentTxn.count(),
    prisma.sip.count(),
    prisma.goal.count(),
    prisma.insurance.count(),
    prisma.insuranceClaim.count(),
    prisma.loan.count(),
    prisma.incomeRecord.count(),
    prisma.expenseRecord.count(),
    prisma.taxProfile.count(),
    prisma.netWorthSnapshot.count(),
    prisma.task.count(),
    prisma.notification.count(),
    prisma.challengeEntry.count(),
    prisma.featureFlag.count(),
  ]);

  console.log('Seed complete:');
  console.log(`  families:          ${families}`);
  console.log(`  users:             ${users}`);
  console.log(`  bank accounts:     ${bankAccounts}`);
  console.log(`  investments:       ${investments}`);
  console.log(`  investment txns:   ${investmentTxns}`);
  console.log(`  SIPs:              ${sips}`);
  console.log(`  goals:             ${goals}`);
  console.log(`  insurance:         ${insurances} (claims: ${claims})`);
  console.log(`  loans:             ${loans}`);
  console.log(`  income records:    ${incomes}`);
  console.log(`  expense records:   ${expenses}`);
  console.log(`  tax profiles:      ${taxProfiles}`);
  console.log(`  net-worth points:  ${snapshots}`);
  console.log(`  tasks:             ${tasks}`);
  console.log(`  notifications:     ${notifications}`);
  console.log(`  challenge entries: ${challenges}`);
  console.log(`  feature flags:     ${featureFlags}`);
  console.log('Login: arjun@wealthpilot.demo / Wealth@123 (all users share the password)');
}

main()
  .catch((e) => {
    console.error('Seed failed:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
