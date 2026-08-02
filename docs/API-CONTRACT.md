# WealthPilot AI — API Contract

Base URL: `http://localhost:4000/api`. All endpoints (except auth) require `Authorization: Bearer <jwt>`.
All Prisma `Decimal` fields are serialized as **numbers** (a global interceptor converts them).
List endpoints that support family aggregation accept `?scope=me|family` (default `me`).
When `scope=family`, the service queries `userId: { in: familyMemberIds }` for the caller's family.

## Conventions

- Controllers use `@CurrentUser() user: AuthUser` (from `src/common/decorators/current-user.decorator.ts`; `AuthUser = { id, email, name, role, familyId }`).
- `JwtAuthGuard` is global; mark public routes with `@Public()` (`src/common/decorators/public.decorator.ts`).
- Admin routes use `@Roles('ADMIN')` + `RolesGuard` (`src/common/`).
- Services get family member ids via `ScopeService.resolveUserIds(user, scope)` (`src/common/scope.service.ts`).
- DTO validation via class-validator; whitelist enabled globally.
- Financial math helpers in `src/common/finance.ts`: `xirr(cashflows)`, `futureValue`, `sipFutureValue`, `requiredMonthlySip`, `monthsBetween`, `computeTaxOldRegime(gross, deductions)`, `computeTaxNewRegime(gross)`.

## Currency

- `Currency` enum: `INR | AED | USD`. **INR is the reporting currency** — all aggregate numbers (summaries, dashboard, analytics, advisor, reports, community) are INR after conversion.
- Bank accounts (`BankAccount.currency`), income records (`IncomeRecord.currency`) and salaries (`User.salaryCurrency`) carry a currency (default `INR`); amounts are stored in that native currency.
- Aggregates convert via the editable `FxRate` table (rate = units of INR per 1 unit of the currency): `GET /fx` → `[{code, toInr}]`, `PATCH /fx/:code` `{toInr}`.
- `GET /banks` list items gain `balanceInr` and `monthlyInterestInr` alongside the native `balance`/`currency`; `belowMinBalance` compares native values.
- Investments (`Investment.currency`) and SIPs (`Sip.currency`) also carry a currency (default `INR`); list items gain `investedAmountInr`/`currentValueInr` (investments) and `amountInr` (SIPs) alongside native amounts, while summaries, allocation and dashboard aggregates are INR (XIRR and return % stay native ratios).
- DTOs accept optional `currency` (bank account create/update, income create, investment create/update, SIP create/update) and `salaryCurrency` (profile update).

## Auth (`/auth`) — implemented in foundation
- `POST /auth/register` `{email,name,password}` → `{accessToken, user}`
- `POST /auth/login` `{email,password}` → `{accessToken, user}`
- `GET /auth/me` → user profile (no passwordHash)
- `GET /auth/google` → redirect; `GET /auth/google/callback` → redirects to `FRONTEND_URL/login?token=...`

## Users (`/users`) — implemented in foundation
- `GET /users/me` full profile; `PATCH /users/me` (name, phone, dateOfBirth, monthlySalary, annualBonus, incrementMonth, retirementAge, currentAge, monthlyExpenses, riskProfile, emergencyFundTarget)
- `GET /users/me/settings` → settings JSON; `PATCH /users/me/settings` merge JSON (currency, language, theme, reminders, notifications)

## Family (`/family`) — implemented in foundation
- `GET /family` → family with members (id, name, email, avatarUrl)
- `POST /family` `{name}`; `POST /family/members` `{email}` adds existing user to caller's family

## Banks (`/banks`) — exemplar module, implemented in foundation
- `GET /banks?scope=` list; `POST /banks`; `PATCH /banks/:id`; `DELETE /banks/:id`
- `GET /banks/summary?scope=` → `{ totalBalance, salaryAccountBalance, monthlyInterest, interestEarnedFy, taxableInterest, accounts: n, lowBalanceAccounts: [...] }`
  - monthlyInterest per account = balance * rate/100/12

## Investments (`/investments`)
- CRUD `GET /investments?scope=&type=`, `POST`, `PATCH /:id`, `DELETE /:id`
- `InvestmentType` includes `REAL_ESTATE` (fractional/strata commercial property). Real-estate investments carry optional `areaSqft` and `rentalYieldPct`; rental income is recorded as `DIVIDEND` transactions (or `IncomeRecord` type `RENTAL`).
- Each investment in list responses is augmented with computed fields:
  `absoluteReturn` (currentValue - investedAmount), `absoluteReturnPct`, `xirr` (from its transactions + current value today), `allocationPct` (share of portfolio current value)
- `GET /investments/:id` → investment + `transactions` (ordered by date desc) + computed fields
- `POST /investments/:id/transactions` `{type, date, amount, units?, nav?}` — BUY/SELL adjust units/invested/currentValue
- `DELETE /investments/:id/transactions/:txnId` — deletes the transaction and reverses its BUY/SELL adjustment (clamped at 0)
- `GET /investments/summary?scope=` → `{ totalInvested, totalCurrent, totalReturnPct, xirr, allocation: [{type,label,value,pct,targetPct}], topPerformers: [...], underperformers: [...] }`
- SIPs: `GET /sips?scope=`, `POST /sips`, `PATCH /sips/:id`, `DELETE /sips/:id`; list items include `nextDate` (next occurrence of dayOfMonth). `GET /sips/summary` → `{ monthlyTotal, active, upcoming: [{id,name,amount,nextDate}] }`

## Goals (`/goals`)
- CRUD `GET /goals?scope=`, `POST`, `PATCH /:id`, `DELETE /:id`
- Every returned goal is augmented with: `completionPct`, `requiredMonthlySip` (to reach target by targetDate at expectedReturnPct), `projectedCompletionDate` (at current monthlyContribution), `projectedAmountAtTarget`, `onTrack` (bool), `recommendation` (string)

## Insurance (`/insurance`)
- CRUD; `GET /insurance/summary?scope=` → `{ totalCoverage, byType: [...], annualPremium, upcomingRenewals: [{id,provider,type,renewalDate,premium}], lifeCoverGapNote }`
- `GET /insurance/:id` includes `claims`; `POST /insurance/:id/claims`

## Loans (`/loans`)
- CRUD; `GET /loans/summary?scope=` → `{ totalOutstanding, totalEmi, byType, creditCards: [{lender, outstanding, creditLimit, utilizationPct, dueDay}] }`

## Cashflow (`/cashflow`)
- `GET /cashflow/income?scope=&months=12`, `POST /cashflow/income`
- `GET /cashflow/expenses?scope=&months=12`, `POST /cashflow/expenses`
- `GET /cashflow/summary?scope=&months=12` → `{ months: [{month:"2026-01", income, expenses, savings, savingsRate}], avgSavingsRate, totalIncome, totalExpenses }`

## Tax (`/tax`)
- `GET /tax?fy=2025-26` → profile for caller (creates default if missing)
- `PATCH /tax/:id` update fields/deductions
- `GET /tax/computation?fy=` → `{ oldRegime: {taxableIncome, tax, cess, total}, newRegime: {...}, recommended: "OLD"|"NEW", savings, taxDue, refundExpected }`
- `GET /tax/suggestions?fy=` → `[{title, detail, impact}]` (80C gap, 80D gap, NPS 80CCD(1B), regime switch, advance tax)

## Tasks (`/tasks`)
- `GET /tasks?scope=&status=&category=` (subtasks nested via `subtasks`, top-level tasks only i.e. parentId null)
- `POST /tasks` (supports parentId, dependsOnId, recurrence), `PATCH /tasks/:id`, `DELETE /tasks/:id`
- `PATCH /tasks/:id/status` `{status}` — completing a recurring task clones it with next due date; completing sets completedAt
- `GET /tasks/summary?scope=` → `{ pending, inProgress, completed, overdue, upcoming: [...5 next by dueDate] }`

## Notifications (`/notifications`)
- `GET /notifications?unread=true` (caller only), `PATCH /notifications/:id/read`, `POST /notifications/read-all`
- `POST /notifications` `{type?, title, message, scheduledFor?, channel?}` custom reminder
- NotificationsService exposes `notify(userId, {type,title,message,channel?})` used by cron jobs + email via SMTP when channel EMAIL
- Cron jobs (`alerts.cron.ts`): daily 8:00 — SIP upcoming (3 days), insurance renewals (reminderDays), FD maturity (30 days), low balance (< minBalance), task due reminders, emergency fund check, goal delayed check; monthly 1st 9:00 — salary credited reminder, tax quarterly advance-tax reminders

## Documents (`/documents`)
- `GET /documents?type=&q=` search by name/tags
- `POST /documents/upload` multipart (`file`, `name`, `type`, `tags`) → stores in S3/MinIO (falls back to local `uploads/` when S3 unreachable)
- `GET /documents/:id/download` → `{url}` presigned (or local stream route)
- `DELETE /documents/:id`; `POST /documents/:id/version` multipart replaces file, bumps version

## Dashboard (`/dashboard`)
- `GET /dashboard?scope=me|family` → the big payload:
```
{
  netWorth, cash, bankBalance, emergencyFund: {current, target, months},
  assets: { mutualFunds, stocks, gold, fd, epf, nps, ppf, other },
  liabilities: { loans, creditCards },
  insuranceCover: { life, health },
  monthlyIncome, monthlyExpenses, monthlySavings, monthlyInvestment (SIP total), savingsRate,
  healthScore: { score /*0-100*/, grade, factors: [{name, score, max, note}] },
  tasks: { pending, overdue, completed, upcoming: [...] },
  upcomingSips: [...], upcomingRenewals: [...], taxDue,
  allocation: [{type,label,value,pct}],
  netWorthHistory: [{date, netWorth}],
  yearlyGrowthPct, projectedWealth: [{year, value}] (next 20y),
  fire: { fireNumber /*25x annual expenses*/, progressPct },
  retirement: { targetCorpus, projectedCorpus, progressPct, onTrack },
  goals: [{id,name,completionPct,onTrack}],
  aiSuggestions: [{id,title,detail,severity,category}] (top 5 from advisor),
  recentActivity: [{date,type,title}] (recent txns/incomes/tasks),
  alerts: [...unread notifications 5]
}
```

## Analytics (`/analytics`)
- `GET /analytics/net-worth-history?scope=&months=24` → snapshots
- `POST /analytics/snapshot?scope=` → computes and upserts today's real net-worth snapshot for the caller (scope=family: every member). A monthly cron (1st, 07:00) records snapshots for all users automatically.
- `GET /analytics/cashflow?scope=&months=12` → same as cashflow summary
- `GET /analytics/allocation?scope=` → current vs target allocation
- `GET /analytics/projection?scope=&years=20&returnPct=11` → `[{year, invested, value}]` (current corpus + SIP compounding)
- `GET /analytics/tax-trend?scope=` → `[{fy, tax}]`

## Advisor (`/advisor`)
- `GET /advisor/recommendations?scope=` → `[{id, title, detail, severity: "info"|"warning"|"critical", category, action: {taskTitle, taskCategory, taskPriority}}]`
  Rule engine over live data: idle cash > 2x monthly expenses, emergency fund < target, life cover < 10x annual income, health cover < 10L, SIP < 20% income, portfolio imbalance vs target allocation, underperforming funds (xirr < 6%), goal off-track, tax deduction gaps, savings account interest < 4%, retirement corpus off-track, credit card utilization > 30%.
- `POST /advisor/recommendations/:id/task` → creates the Task from a recommendation (aiGenerated=true)
- `GET /advisor/monthly-insights?scope=` → narrative summary `{month, highlights: [...], concerns: [...], actions: [...]}`

## Reports (`/reports`)
- `GET /reports/:type?scope=&fy=` where type ∈ `monthly|annual|investment|goal|tax|insurance|networth|cashflow|portfolio|family` → `application/pdf` stream (pdfkit)

## Community (`/community`)
- `GET /community/leaderboard` → anonymized families ranked by savings rate `[{rank, alias, savingsRate, isYou}]`
- `GET /community/benchmarks` → `{ avgSavingsRate, avgAllocation: [...], yourSavingsRate, healthPercentile }`
- `GET /community/challenges` → `[{challenge, streak, yourFamily}]`

## Admin (`/admin`) — all `@Roles('ADMIN')`
- `GET /admin/users`; `PATCH /admin/users/:id` (role, familyId); `DELETE /admin/users/:id`
- `GET /admin/audit-logs?limit=100`
- `GET /admin/feature-flags`; `PATCH /admin/feature-flags/:key` `{enabled}`
- `POST /admin/backup` → JSON dump of all tables (download)
- `GET /admin/stats` → `{users, families, investments, tasksCompleted}`
