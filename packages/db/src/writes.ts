import type { BwamCreateEvent, CloneDeployRecord, DeployStatus } from "@echo/shared"
import type { PgPool } from "./pool.js"

export function statusFromDryRun(dryRun: boolean): DeployStatus {
  return dryRun ? "dry_run" : "cloned"
}

export async function insertDeploy(
  pool: PgPool | null,
  row: CloneDeployRecord,
): Promise<void> {
  if (!pool) return
  try {
    await pool.query(
      `insert into deploys (
        bwam_signature, bwam_mint, our_mint, our_signature,
        name, symbol, uri, dev_buy_lamports, slot_delta, detect_to_send_ms,
        status, error
      ) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12)`,
      [
        row.bwamSignature,
        row.bwamMint,
        row.ourMint,
        row.ourSignature,
        row.name,
        row.symbol,
        row.uri,
        row.devBuyLamports.toString(),
        row.slotDelta,
        row.detectToSendMs,
        row.status,
        row.error,
      ],
    )
  } catch (err) {
    console.error("[db] insert deploy", err)
  }
}

export async function logDetected(
  pool: PgPool | null,
  event: BwamCreateEvent,
): Promise<void> {
  await insertDeploy(pool, {
    bwamSignature: event.signature,
    bwamMint: event.mint,
    ourMint: null,
    ourSignature: null,
    name: event.name,
    symbol: event.symbol,
    uri: event.uri,
    devBuyLamports: event.devBuyLamports,
    slotDelta: null,
    detectToSendMs: null,
    status: "detected",
    error: null,
  })
}

export async function recordTreasurySnapshot(
  pool: PgPool | null,
  snapshot: {
    balanceLamports: bigint
    retainerLamports: bigint
    availableLamports: bigint
    dailySpentLamports: bigint
  },
): Promise<void> {
  if (!pool) return
  try {
    await pool.query(
      `insert into treasury_snapshots (
        balance_lamports, retainer_lamports,
        available_for_dev_buy_lamports, daily_spent_lamports
      ) values ($1,$2,$3,$4)`,
      [
        snapshot.balanceLamports.toString(),
        snapshot.retainerLamports.toString(),
        snapshot.availableLamports.toString(),
        snapshot.dailySpentLamports.toString(),
      ],
    )
  } catch (err) {
    console.error("[db] treasury snapshot", err)
  }
}

export async function recordBurn(
  pool: PgPool | null,
  row: {
    mint: string
    lamportsSpent: bigint
    tokensBurned: string
    signature: string | null
  },
): Promise<void> {
  if (!pool) return
  try {
    await pool.query(
      `insert into burns (mint, lamports_spent, tokens_burned, signature)
       values ($1,$2,$3,$4)`,
      [
        row.mint,
        row.lamportsSpent.toString(),
        row.tokensBurned,
        row.signature,
      ],
    )
  } catch (err) {
    console.error("[db] burn", err)
  }
}