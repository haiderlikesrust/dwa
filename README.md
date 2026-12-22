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

3. Run `pnpm install` and `pnpm build`.
4. Apply all migrations with `node --env-file=.env packages/db/migrate.mjs`. Dokploy runs the same migrations automatically.
5. Bot: `pnpm dev:bot` (`DRY_RUN=true` by default)
6. Copy the [web template](deploy/dokploy.env.example) to `apps/web/.env.local` and set its DATABASE_URL to match the bot. Keep signing keys out of this file.
7. Site: `pnpm dev:web`

## Environment

The root .env is for local bot settings. For Dokploy use the [bot template](deploy/dokploy.bot.env.example) and [web template](deploy/dokploy.env.example) in separate Applications. See [deployment modes](docs/DOKPLOY.md#bot-environment).

**Security:** Do not prefix `DATABASE_URL` with `NEXT_PUBLIC_`. The live deploy feed uses polling against `/api/deploys`, not a direct DB connection from the browser.

## Mirror behavior

- Dry run records source launches, including excluded Mayhem and deprecated cashback launches. It never requests swaps, signs transactions or claims fees.
- Live launches retain the source metadata URI, quote mint and holder reward setting. SOL and USDC use the standard Pump fee schedule. Custom quotes use the source creator rate in basis points.
- For token pairs, Jupiter builds an exact-input route from SOL within the dev buy budget. The swap, mint and buy execute together. Sales swap the quoted proceeds back to SOL in the same transaction. Jupiter slippage is capped at 1% or the configured limit, whichever is lower. Any output above the amount used stays in the wallet. An existing wrapped SOL account blocks the swap to protect its balance.
- Small packets use Helius Sender. Larger transactions use Solana v1 via the configured RPC, which must support v1 simulation and submission. No temporary address tables are needed. An unsupported route, failed simulation or oversize packet stops the attempt before broadcast. Network fees still apply to failed on-chain transactions.
- Postgres persists pending fee splits across restarts. Checks back off to 15 minutes without a deadline. Only the source wallet's share moves to the treasury. Holder reward vaults are left alone. Inspect `fee_mirrors` for pending, verified or review states. A conflicting confirmed write or changed authority needs manual review. Verified splits are a snapshot, not an ongoing sync of later edits.
- Open sell positions remain in memory. Reconcile balances and any uncertain transaction outcomes before restarting a live worker.

## Safety

- `DRY_RUN=true` by default, `KILL_SWITCH`, a reserve and a per-launch maximum. No daily spending cap.

## Tests

```bash
pnpm test
pnpm --filter @echo/bot test
```

## Legal / risk

Cloning another dev's coins may violate platform terms and carries financial risk. Use at your own discretion.