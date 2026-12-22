import type { PgPool } from "./pool.js"

export interface DeployRow {
  bwam_mint: string
  bwam_signature: string
  id: string
  symbol: string
  name: string
  status: string
  detect_to_send_ms: number | null
  dev_buy_lamports: string
  our_mint: string | null
  created_at: Date
}

export interface TreasuryRow {
  balance_lamports: string
  retainer_lamports: string
  available_for_dev_buy_lamports: string
  daily_spent_lamports: string
  recorded_at: Date
}

export interface BurnRow {
  id: string
  mint: string
  lamports_spent: string
  tokens_burned: string
  signature: string | null
  created_at: Date
}

export async function countDeploys(pool: PgPool | null): Promise<number> {
  if (!pool) return 0
  const { rows } = await pool.query<{ count: string }>(
    "select count(*)::text as count from deploys",
  )
  return Number(rows[0]?.count ?? 0)
}

export async function listDeploys(
  pool: PgPool | null,
  limit = 40,
): Promise<DeployRow[]> {
  if (!pool) return []
  const { rows } = await pool.query<DeployRow>(
    `select id, bwam_mint, bwam_signature, symbol, name, status, detect_to_send_ms, dev_buy_lamports::text,
            our_mint, created_at
     from deploys
     order by created_at desc
     limit $1`,
    [limit],
  )
  return rows
}

export async function latestTreasurySnapshot(
  pool: PgPool | null,
): Promise<TreasuryRow | null> {
  if (!pool) return null
  const { rows } = await pool.query<TreasuryRow>(
    `select balance_lamports::text, retainer_lamports::text,
            available_for_dev_buy_lamports::text, daily_spent_lamports::text,
            recorded_at
     from treasury_snapshots
     order by recorded_at desc
     limit 1`,
  )
  return rows[0] ?? null
}

export async function listBurns(
  pool: PgPool | null,
  limit = 50,
): Promise<BurnRow[]> {
  if (!pool) return []
  const { rows } = await pool.query<BurnRow>(
    `select id, mint, lamports_spent::text, tokens_burned, signature, created_at
     from burns
     order by created_at desc
     limit $1`,
    [limit],
  )
  return rows
}

export async function sumBurnLamports(pool: PgPool | null): Promise<bigint> {
  if (!pool) return BigInt(0)
  const { rows } = await pool.query<{ sum: string | null }>(
    "select coalesce(sum(lamports_spent), 0)::text as sum from burns",
  )
  return BigInt(rows[0]?.sum ?? "0")
}