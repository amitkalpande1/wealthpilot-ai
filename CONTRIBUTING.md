# Contributing to WealthPilot AI

Thanks for your interest! WealthPilot is a self-hosted personal financial OS — contributions of all sizes are welcome.

## Getting started

1. Fork and clone the repo
2. `npm install` (Node ≥ 20 required)
3. `docker compose up -d postgres minio mailpit`
4. `cd backend && copy .env.example .env && npx prisma migrate dev && npx prisma db seed`
5. `npm run dev` — API :4000, web :3000, Eve assistant :2000
6. Sign in with the seeded demo user `arjun@wealthpilot.demo` / `Wealth@123`

The AI assistant additionally needs an `ANTHROPIC_API_KEY` in `assistant/.env.local` (copy `assistant/.env.example`).

## Project layout

| Path | What it is |
|---|---|
| `backend/` | NestJS 11 + Prisma API. One module per feature — copy `src/banks/` as the pattern. |
| `frontend/` | Next.js 15 app. One page per feature — copy `src/app/(app)/banks/page.tsx` as the pattern. |
| `assistant/` | Vercel Eve agent (local). Tools in `agent/tools/`, one `defineTool` per file. |
| `docs/API-CONTRACT.md` | The REST contract. **Update it in the same PR as any endpoint change.** |

## Rules of the road

- `npm test` and both builds (`npm run build`) must pass.
- All money amounts are Prisma `Decimal`; convert with the `num()` helper before arithmetic. INR is the reporting currency — foreign amounts convert via the `FxRate` table.
- Never commit `.env*` files (except `.env.example`), database dumps, uploaded documents, or `.eve/` runtime state. The `.gitignore` enforces this — don't fight it.
- Financial calculations (tax slabs, XIRR, SIP math) live in `backend/src/common/finance.ts` and need unit tests.

## Reporting bugs / requesting features

Open a GitHub issue with reproduction steps (bugs) or the use case (features). For security issues, see [SECURITY.md](SECURITY.md).
