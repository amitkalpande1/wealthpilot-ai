# WealthPilot AI

**Your personal financial operating system.** A full-stack wealth-management application for Indian households — net worth, investments, SIPs, goals, insurance, tax, tasks, smart alerts, an AI financial advisor, PDF reports, documents vault, and a combined family dashboard.

![Stack](https://img.shields.io/badge/stack-Next.js%2015%20·%20NestJS%2011%20·%20PostgreSQL%20·%20Prisma-blue)

## Features

- **Three scopes** — you, your spouse, and a combined **Family** dashboard (toggle in the top bar). Each member's finances stay separate; family view aggregates everything.
- **Dashboard** — net worth, financial health score, FIRE progress, retirement projection, asset allocation, cash flow, upcoming SIPs/renewals/tax, AI suggestions, recent activity.
- **Banks** — multi-bank accounts, salary/primary flags, interest tracking, min-balance alerts, nominee.
- **Investments** — mutual funds, stocks, ETFs, gold, FDs/RDs, PPF/EPF/NPS, bonds; XIRR, absolute returns, allocation vs target, transactions, dividend history, goal mapping, SIPs with step-up.
- **Goals** — home, education, retirement, emergency fund, custom; required SIP, projected completion, on-track detection, recommendations.
- **Insurance** — health/life/term/vehicle/home/travel, premiums, renewals with reminders, claims, nominee; plus loans & credit cards with utilization tracking.
- **Tax** — Indian old vs new regime computation (FY 2025-26 slabs), deductions, advance tax, refund, AI tax suggestions.
- **Tasks** — priorities, due dates, subtasks, dependencies, recurrence; AI recommendations become tasks in one click.
- **Smart alerts** — cron-driven: SIP due, low balance, renewal, FD maturity, tax due, goal delayed, emergency fund low; in-app + email channels.
- **AI advisor** — a transparent rule engine over your live data: idle cash, cover gaps, portfolio imbalance, underperformers, retirement drift, tax optimization.
- **Documents** — encrypted-at-rest vault (S3/MinIO), versioned, searchable, typed (PAN, Aadhaar, Form 16, ITR, …).
- **Reports** — 10 PDF reports (monthly/annual wealth, investment, goal, tax, insurance, net worth, cash flow, portfolio, family).
- **Community** — multi-family support, anonymized leaderboard, benchmarks, savings/investment streaks, learning content.
- **Admin** — user & role management, feature flags, audit logs, JSON backup.

## Quick start

Prereqs: Node.js ≥ 20, Docker Desktop.

```bash
npm install
```

```bash
docker compose up -d postgres minio mailpit
```

```bash
cd backend && copy .env.example .env && npx prisma migrate dev --name init && npx prisma db seed
```

```bash
npm run dev
```

- Web: http://localhost:3000 — API: http://localhost:4000/api
- Mail UI (dev alerts): http://localhost:8025 — MinIO console: http://localhost:9001

**Demo logins** (seeded): `arjun@wealthpilot.demo` / `meera@wealthpilot.demo` — password `Wealth@123`.

### Full Docker

```bash
docker compose up --build
```

## Scripts

| Command | What it does |
|---|---|
| `npm run dev` | API (4000) + web (3000) concurrently |
| `npm run build` | Build both apps |
| `npm run db:migrate` | Prisma migrate dev |
| `npm run db:seed` | Seed realistic sample data |
| `npm test` | Backend unit tests |
| `npm run test:e2e` | Backend e2e tests |

## Configuration

Copy `backend/.env.example` → `backend/.env` and `frontend/.env.example` → `frontend/.env.local`. Google login works out of the box once `GOOGLE_CLIENT_ID`/`GOOGLE_CLIENT_SECRET` are set (callback `/api/auth/google/callback`); the email/password flow needs nothing extra.

## Documentation

- [Architecture](docs/ARCHITECTURE.md) — system design, data model, module map
- [API contract](docs/API-CONTRACT.md) — every endpoint and payload
- [Deployment](docs/DEPLOYMENT.md) — production checklist, Docker, CI/CD

## Security

JWT auth (bearer), role-based guards (ADMIN/MEMBER), per-record ownership checks, bcrypt password hashing, audit logging, input validation on every endpoint (class-validator whitelist), CORS locked to the frontend origin, secrets via environment, 2FA-ready session model. Documents are stored in private S3 buckets with presigned, expiring download URLs. See [SECURITY.md](SECURITY.md) for reporting vulnerabilities and deployment guidance.

## AI Assistant

The `assistant/` workspace is a [Vercel Eve](https://vercel.com/docs/eve) agent running fully locally (no cloud dependency) with Claude as the model. It reads and writes your financial data through the REST API, extracts records from uploaded receipts/statements, and answers portfolio questions in the in-app chat panel. Configure `assistant/.env.local` (see `assistant/.env.example`) with your `ANTHROPIC_API_KEY`.

## Contributing & License

Contributions welcome — see [CONTRIBUTING.md](CONTRIBUTING.md). Licensed under the [MIT License](LICENSE).
