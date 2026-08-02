# WealthPilot AI — Architecture

## System overview

```mermaid
flowchart LR
  subgraph Client
    W[Next.js 15 App Router<br/>React 19 · Tailwind 4 · TanStack Query]
  end
  subgraph API["NestJS 11 (REST, /api)"]
    AUTH[Auth · JWT + Google OAuth]
    MODS[Feature modules<br/>banks · investments · goals · insurance · loans<br/>cashflow · tax · tasks · documents]
    AGG[Aggregation layer<br/>dashboard · analytics · advisor · reports · community · admin]
    CRON[Cron scheduler<br/>daily & monthly alert jobs]
  end
  DB[(PostgreSQL 17<br/>Prisma 6)]
  S3[(MinIO / S3<br/>documents)]
  SMTP[(SMTP / Mailpit<br/>email alerts)]

  W -->|Bearer JWT| AUTH
  W --> MODS
  W --> AGG
  MODS --> DB
  AGG --> DB
  CRON --> DB
  CRON --> SMTP
  MODS --> S3
```

## Monorepo layout

```
fin-planner/
├── backend/           NestJS API
│   ├── prisma/        schema.prisma + seed.ts
│   └── src/
│       ├── common/    guards, decorators, ScopeService, finance math, Decimal interceptor
│       ├── auth/      JWT + Google strategies
│       └── <feature>/ module + controller + service + dto per feature
├── frontend/          Next.js app
│   └── src/
│       ├── app/       (app)/ route group = authenticated shell; login/
│       ├── components/ui + layout + feature components
│       └── lib/       api client, hooks, formatters, scope context
├── docs/              this file, API-CONTRACT.md, DEPLOYMENT.md
└── docker-compose.yml postgres + minio + mailpit + api + web
```

## Key design decisions

### Scope model (Me / Husband / Family)
Every user's finances are isolated by `userId`. A `Family` groups users; list/summary endpoints accept `?scope=me|family`. `ScopeService.resolveUserIds()` expands `family` to all member ids, and services filter `userId IN (…)`. The frontend keeps the active scope in a React context persisted to localStorage; the topbar switcher flips every query on the page. This keeps aggregation server-side and consistent everywhere (dashboard, reports, advisor).

### Financial math is centralized
`src/common/finance.ts` owns XIRR (bisection on NPV), SIP future value, required-SIP, and both Indian tax regimes (FY 2025-26 slabs, 87A rebates, 4% cess). Goals, dashboard, advisor, tax, and reports all consume the same functions — one place to update when slabs change. Unit tests pin these down.

### Decimal handling
Prisma `Decimal(14,2)` for all money. A global `DecimalInterceptor` converts Decimals to plain numbers at the response boundary, so the frontend never parses strings. Inside services, `num()` coerces before arithmetic.

### AI advisor = transparent rule engine
Recommendations are deterministic rules over live data (idle cash, cover gaps, imbalance vs target allocation, XIRR underperformers, retirement drift, tax gaps, credit utilization). Each carries an `action` so `POST /advisor/recommendations/:id/task` turns it into a tracked Task (`aiGenerated: true`). Deterministic > hallucinated for money; the engine is a single service you can extend or swap for an LLM later.

### Alerts
`@nestjs/schedule` cron jobs (daily 08:00, monthly 1st 09:00) scan SIP dates, renewals, FD maturities, min balances, task due dates, goal drift — writing `Notification` rows (deduped over 3 days) and optionally sending email via SMTP. The frontend polls unread notifications for the topbar badge.

### Documents
S3-compatible storage (MinIO in dev). Uploads go to a private bucket under `userId/…` keys; downloads are 15-minute presigned URLs. If S3 is unreachable the service degrades to local `uploads/` storage (`local:` key prefix) so the feature works without infrastructure.

### Reports
Server-side PDF generation with pdfkit — a shared layout helper (header band, key-value rows, tables) and one query block per report type. Streaming response, no temp files.

### AuthN/AuthZ
JWT bearer (1-day expiry) with a global guard; `@Public()` opts out (login, register, Google callback). `RolesGuard` + `@Roles('ADMIN')` protect the admin surface. Google OAuth is conditionally registered only when client credentials exist. Every mutation does a per-record ownership check (`ensureOwned` pattern).

## Data model highlights

- `User` carries planning inputs (salary, expenses, retirement age, risk profile, emergency-fund target) used by advisor/dashboard math.
- `Investment` + `InvestmentTxn` give XIRR-ready cashflow history; `Sip` links to investments with annual step-up.
- `Goal` supports user **or** family ownership (home purchase is a family goal).
- `Task` is self-referential twice: `parentId` (subtasks) and `dependsOnId` (dependencies), plus recurrence cloning on completion.
- `NetWorthSnapshot` (unique per user+date) powers history charts and yearly growth.
- `AuditLog`, `FeatureFlag`, `ChallengeEntry` back the admin panel and community features.

## Frontend architecture

- **App shell**: route group `(app)` wraps pages with an auth guard, glass sidebar, topbar (scope switcher, theme toggle, unread badge). Mobile gets a bottom nav.
- **Data**: TanStack Query; `useScopedQuery` appends the active scope and keys the cache on it, so switching Me ↔ Family refetches everything naturally. Mutations invalidate by key prefix.
- **Design system**: Tailwind 4 CSS-first tokens; light/dark via `next-themes` (class strategy). Glassmorphism via a `.glass` utility (blur + translucent surface). Charts use a CVD-validated 8-slot categorical palette exposed as `--series-1…8` CSS variables, with fixed status colors — Recharts reads the variables so charts re-theme automatically.
- **Motion**: Framer Motion staggered lists and dialog springs, kept subtle.

## Testing

- **Unit** (`jest`): finance math (XIRR, SIP, both tax regimes), service logic with mocked Prisma.
- **E2E** (`supertest`): auth flow against the real Nest app with an in-memory Prisma stub — runs without a database.
- CI (GitHub Actions) runs install → prisma generate → build both apps → tests.

## Extending

Add a feature = one Prisma model + one Nest module (copy `banks/`) + one page (copy `banks/page.tsx`) + a line in `app.module.ts` and the sidebar. The scope, auth, Decimal, and design-system layers come for free.
