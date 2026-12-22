# ECHO — BWAM copy-deployer

Monorepo for a Yellowstone gRPC bot that mirrors BWAM's pump.fun `create_v2` deploys and a Next.js dashboard backed by **PostgreSQL**.

## Why PostgreSQL (not MariaDB / MongoDB)

| Store | Fit for ECHO |
|-------|----------------|
| **PostgreSQL** | Best match: relational deploys/positions/treasury, time-ordered queries, JSONB if needed, same schema we already had from Supabase. |
| MariaDB | Works with small SQL tweaks; fewer ecosystem defaults for `jsonb` / enums. |
| MongoDB | Document model fights multiple related tables; no native joins for dashboard aggregates. |

## Structure

| Path | Role |
|------|------|
| `apps/bot` | Detector → clone → fee mirror → chip sells → buyback/burn |
| `apps/web` | ECHO UI; reads DB via server components + `/api/deploys` polling |
| `packages/db` | `pg` pool, read/write queries |
| `packages/shared` | Curve math, parsers, types |
| `db/migrations` | PostgreSQL schema |

## Deployment

See [Dokploy setup](docs/DOKPLOY.md) for the web image, PostgreSQL, migrations and rolling updates.

## Setup

1. Copy `.env.example` → `.env` (repo root). Bot loads `../../.env` then cwd.
2. Start Postgres locally (Docker example):

   ```bash
   docker run -d --name echo-pg -e POSTGRES_USER=echo -e POSTGRES_PASSWORD=echo -e POSTGRES_DB=echo -p 5432:5432 postgres:16
   ```

3. Apply schema:

   ```bash
   psql "%DATABASE_URL%" -f db/migrations/001_init.sql
   ```

   On Unix: `psql "$DATABASE_URL" -f db/migrations/001_init.sql`

4. `pnpm install` && `pnpm build`
5. Bot: `pnpm dev:bot` (`DRY_RUN=true` by default)
6. Copy the [web template](deploy/dokploy.env.example) to `apps/web/.env.local` and set its DATABASE_URL to match the bot. Keep signing keys out of this file.
7. Site: `pnpm dev:web`

## Environment

The root .env is for local bot settings. For Dokploy use the [bot template](deploy/dokploy.bot.env.example) and [web template](deploy/dokploy.env.example) in separate Applications. See [deployment modes](docs/DOKPLOY.md#bot-environment).

**Security:** Do not prefix `DATABASE_URL` with `NEXT_PUBLIC_`. The live deploy feed uses polling against `/api/deploys`, not a direct DB connection from the browser.

## Safety

- `DRY_RUN=true` by default, `KILL_SWITCH`, a reserve and a per-launch maximum. No daily spending cap.

## Tests

```bash
pnpm test
```

## Legal / risk

Cloning another dev's coins may violate platform terms and carries financial risk. Use at your own discretion.