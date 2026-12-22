# DWAM on Dokploy

Use a Dockerfile Application and a managed PostgreSQL 17 database in the same project. The default target serves the website and API only. It does not start a trader.

## Initial setup

1. Create a PostgreSQL service with persistent storage and enable backups. Use a database dedicated to this application. Keep the database port internal.
2. Create a Dokploy Application for haiderlikesrust/dwa on branch `main`. Select Dockerfile build, repository root context, `Dockerfile`, target `web` (default). Leave the command unset. Use one replica.
3. Copy [the web environment template](../deploy/dokploy.env.example) into the application environment. Set DATABASE_URL to the internal connection URL. Set MAIN_COIN_MINT if available. Keep credentials out of build arguments and do not add wallet secrets to the web service.
4. Route the intended domain to container port 3000 and enable HTTPS. Optionally add a named volume `dwam-static` at `/app/apps/web/.next/static` writable by UID 1000. Keep the application on the same node for a local volume. The startup script retains earlier static assets for 30 days.
5. In Advanced, configure the update and rollback policies below. Use the Dockerfile health check. If an explicit health check is needed, use the JSON below.
6. Deploy. The web entrypoint applies pending SQL migrations under a PostgreSQL transaction lock. Verify `/api/health` returns HTTP 200 and `/api/deploys` returns `connected: true`. A 503 means the schema or connection is unavailable. Check deployment logs before routing traffic.

## Web update policy

```json
{"Parallelism":1,"Delay":0,"FailureAction":"rollback","Monitor":60000000000,"MaxFailureRatio":0,"Order":"start-first"}
```

## Web rollback policy

```json
{"Parallelism":1,"Delay":0,"FailureAction":"pause","Monitor":60000000000,"MaxFailureRatio":0,"Order":"start-first"}
```

## Health check for port 3000

```json
{"Test":["CMD","node","-e","fetch('http://127.0.0.1:3000/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"],"Interval":5000000000,"Timeout":3000000000,"StartPeriod":60000000000,"Retries":3}
```

Keep future migrations additive so both web versions can read the schema during rollouts. Rollbacks revert the image only. Add new numbered SQL files instead of modifying applied migrations.

## Detection-only dry run

Create a separate Application from the same Git branch with build target `bot`, a single replica and no public domain. Set DATABASE_URL to the same private Postgres URL as the web service. Set DETECTION_ONLY=true and DRY_RUN=true. Leave wallet secrets unset. SOLANA_RPC_URL defaults to the public mainnet RPC. A dedicated RPC can reduce rate limits.

This mode observes confirmed transactions only. It checks the latest 12 wallet transactions at first startup and then resumes from the saved signature. The dashboard shows the on-chain time, source mint and transaction, and the last completed poll. Estimated BWAM spend is the wallet balance decrease less the transaction fee, which can include rent or transfers. This worker never signs or sends.

## Bot environment

Use [the bot template](../deploy/dokploy.bot.env.example) in the bot Application only. Use the separate web template for the website. Keep runtime secrets out of build arguments. Keep the internal database URL identical on both services. Use one worker replica and stop-first updates. Changes to a Dokploy runtime environment take effect on redeploy.

DRY_RUN=true always selects the wallet-free detector. Live trading requires both DRY_RUN=false and DETECTION_ONLY=false, a solvent signer and Yellowstone credentials. KILL_SWITCH=true stops startup. The treasury wallet defaults to the signer. Use the same address for the trading budget and fee claims. A separate treasury address does not authorize spending its funds.

### Creator fees

For live trading, use an RPC with v1 transaction simulation, submission and history. Jupiter obtains the quote token for USDC and custom pairs using the dev buy budget. The optional `JUPITER_API_KEY` belongs only in the bot environment. The configured RPC handles larger atomic transactions directly. The bot does not create lookup tables or pay rent for them. See [mirror behavior](../README.md#mirror-behavior) for limits and recovery.

The observer never imports the claimer or reads wallet keys. Leave DETECTION_ONLY=true and DRY_RUN=true to monitor BWAM without touching the main coin. Change only SOLANA_RPC_URL for a private HTTP RPC, then redeploy the bot. No gRPC subscription is needed in this mode.

The separate trading entrypoint has an optional creator fee check every 10 seconds. It defaults off and requires CLAIM_CREATOR_FEES=true, live mode, MAIN_COIN_MINT and the treasury signer. It only handles SOL for a direct creator, not a shared fee configuration. Creator vaults aggregate fees across that creator's mints. The claimer skips an AMM collection if the signer already has a wrapped SOL account. Claims are simulated and skipped if they would not increase the SOL balance. A pending check or transaction blocks another attempt. Collected SOL is counted on the next treasury refresh under the existing caps.

The daily counter is for reporting only. On startup the bot restores it from saved cloned launches for the current UTC day. Open positions are still in memory and are lost on restart. Do not enable live trading on the assumption that rolling updates preserve trading state.

See [Dokploy rolling updates](https://docs.dokploy.com/docs/core/applications/zero-downtime) and [advanced settings](https://docs.dokploy.com/docs/core/applications/advanced).
