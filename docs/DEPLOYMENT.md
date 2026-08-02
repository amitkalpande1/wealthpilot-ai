# WealthPilot AI — Deployment Guide

## 1. Docker Compose (single host)

The repo ships a production-shaped compose file:

```bash
docker compose up --build -d
```

Services: `postgres` (17), `minio` (S3), `mailpit` (SMTP dev), `backend` (NestJS, runs `prisma migrate deploy` on boot), `frontend` (Next.js standalone).

**Before exposing publicly**, override in a `docker-compose.prod.yml`:

- `JWT_SECRET` — long random string (`openssl rand -hex 32`)
- `POSTGRES_PASSWORD` + matching `DATABASE_URL`
- `MINIO_ROOT_USER/PASSWORD` + matching `S3_ACCESS_KEY/SECRET_KEY`
- `SMTP_*` — a real provider (SES, Postmark, Resend SMTP)
- `FRONTEND_URL` / `NEXT_PUBLIC_API_URL` — your real domains (CORS depends on it)
- Remove published ports for postgres/minio; front everything with a TLS reverse proxy (Caddy/Traefik/nginx)

## 2. Managed platforms

| Piece | Options |
|---|---|
| Frontend | Vercel (set `NEXT_PUBLIC_API_URL`) or any Node host (`next build && next start`, standalone output) |
| Backend | Railway / Render / Fly.io / ECS — container from `backend/Dockerfile`; run `npx prisma migrate deploy` as release command |
| Database | Neon / Supabase / RDS — plain PostgreSQL, set `DATABASE_URL` |
| Storage | Real S3 / R2 / Spaces — set `S3_ENDPOINT` (empty for AWS), keys, bucket |
| Email | Any SMTP provider |

## 3. Environment reference

See `backend/.env.example` and `frontend/.env.example` — every variable the apps read, with dev defaults. Nothing else is required.

## 4. Production checklist

- [ ] Strong `JWT_SECRET`; rotate on compromise (invalidates sessions)
- [ ] `prisma migrate deploy` in the release pipeline (never `db push` in prod)
- [ ] Postgres backups: nightly `pg_dump` + WAL archiving (or managed provider PITR); admin panel JSON backup is a convenience, not a backup strategy
- [ ] S3 bucket private, presigned URLs only (default behavior)
- [ ] TLS everywhere; HSTS at the proxy
- [ ] CORS: `FRONTEND_URL` set to the exact origin
- [ ] Set Google OAuth authorized redirect to `https://api.<domain>/api/auth/google/callback`
- [ ] Log drain + uptime monitoring on `/api` (any authenticated 200 works as a probe)
- [ ] Seed script is for demo data — do **not** run in production

## 5. CI/CD

`.github/workflows/ci.yml` runs on every push/PR: install → prisma generate → build backend + frontend → unit tests → e2e tests. Add a deploy job per your platform (e.g. `railway up`, `flyctl deploy`, or a Docker registry push) gated on the main branch.

## 6. Scaling notes

- The API is stateless (JWT) — scale horizontally behind a load balancer; cron jobs should then run on a single instance (set an env flag or move to a worker).
- Postgres is the only stateful service; add read replicas before sharding.
- Heavy report generation streams PDFs — no temp storage needed; offload to a queue if reports grow.
