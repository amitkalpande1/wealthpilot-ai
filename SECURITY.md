# Security Policy

WealthPilot is a **self-hosted** application that handles sensitive personal financial data. Security reports are taken seriously.

## Reporting a vulnerability

Please **do not open a public issue** for security vulnerabilities. Instead, use GitHub's private vulnerability reporting ("Report a vulnerability" under the Security tab) on this repository. You'll get a response as soon as possible.

## Deployment guidance for users

- This app is designed to run on your own machine or private network. **Do not expose it to the internet without hardening** (strong `JWT_SECRET`, TLS, rate limiting, real SMTP/S3 credentials) — see [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).
- Never commit `.env*` files, database dumps, or uploaded documents. The repository's `.gitignore` excludes them by default.
- The seeded demo credentials (`Wealth@123`) are for local demos only — change or delete them anywhere reachable by others.
- Your Anthropic API key lives in `assistant/.env.local` and is used server-side only; rotate it if leaked.
