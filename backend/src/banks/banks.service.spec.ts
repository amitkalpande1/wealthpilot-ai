import { Test } from '@nestjs/testing';
import { NotFoundException } from '@nestjs/common';
import { BanksService } from './banks.service';
import { PrismaService } from '../prisma/prisma.service';
import { ScopeService } from '../common/scope.service';
import { FxService } from '../common/fx.service';
import { AuthUser } from '../common/decorators/current-user.decorator';

const user: AuthUser = { id: 'u1', email: 'a@b.c', name: 'Amit', role: 'MEMBER', familyId: 'f1' };

const accounts = [
  {
    id: 'acc1',
    userId: 'u1',
    bankName: 'HDFC',
    currency: 'INR',
    balance: 300000,
    interestRate: 3,
    minBalance: 10000,
    isSalaryAccount: true,
    isPrimary: true,
    interestEarnedFy: 12000,
    user: { id: 'u1', name: 'Amit' },
  },
  {
    id: 'acc2',
    userId: 'u1',
    bankName: 'Axis',
    currency: 'INR',
    balance: 5000,
    interestRate: 3,
    minBalance: 25000,
    isSalaryAccount: false,
    isPrimary: false,
    interestEarnedFy: 500,
    user: { id: 'u1', name: 'Amit' },
  },
];

describe('BanksService', () => {
  let service: BanksService;
  const prisma = {
    bankAccount: {
      findMany: jest.fn().mockResolvedValue(accounts),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
      delete: jest.fn(),
    },
  };
  const scope = { resolveUserIds: jest.fn().mockResolvedValue(['u1']) };
  const fx = {
    getRates: async () => ({ INR: 1, AED: 23.7, USD: 87 }),
    toInr: (a: number, c: string | null | undefined, r: Record<string, number>) => a * (r[c ?? 'INR'] ?? 1),
  };

  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.bankAccount.findMany.mockResolvedValue(accounts);
    scope.resolveUserIds.mockResolvedValue(['u1']);
    const module = await Test.createTestingModule({
      providers: [
        BanksService,
        { provide: PrismaService, useValue: prisma },
        { provide: ScopeService, useValue: scope },
        { provide: FxService, useValue: fx },
      ],
    }).compile();
    service = module.get(BanksService);
  });

  it('list computes monthly interest and min-balance flag', async () => {
    const result = await service.list(user);
    expect(result[0].monthlyInterest).toBeCloseTo((300000 * 3) / 100 / 12);
    expect(result[0].belowMinBalance).toBe(false);
    expect(result[1].belowMinBalance).toBe(true);
  });

  it('summary aggregates balances, interest and low-balance accounts', async () => {
    const summary = await service.summary(user);
    expect(summary.totalBalance).toBe(305000);
    expect(summary.salaryAccountBalance).toBe(300000);
    expect(summary.interestEarnedFy).toBe(12500);
    expect(summary.taxableInterest).toBe(2500); // above the 10k 80TTA allowance
    expect(summary.lowBalanceAccounts).toHaveLength(1);
    expect(summary.lowBalanceAccounts[0].id).toBe('acc2');
  });

  it('create clears other primary flags when new account is primary', async () => {
    prisma.bankAccount.create.mockResolvedValue({ id: 'new' });
    await service.create(user, { bankName: 'SBI', accountType: 'SAVINGS', balance: 100, isPrimary: true } as any);
    expect(prisma.bankAccount.updateMany).toHaveBeenCalledWith({
      where: { userId: 'u1' },
      data: { isPrimary: false },
    });
  });

  it('update rejects records the user does not own', async () => {
    prisma.bankAccount.findFirst.mockResolvedValue(null);
    await expect(service.update(user, 'someone-elses', {} as any)).rejects.toThrow(NotFoundException);
  });

  it('scope=family queries all member ids', async () => {
    scope.resolveUserIds.mockResolvedValue(['u1', 'u2']);
    await service.list(user, 'family');
    expect(prisma.bankAccount.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: { in: ['u1', 'u2'] } } }),
    );
  });
});
