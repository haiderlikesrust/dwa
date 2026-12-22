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
  mint_decimals: number | null
  signature: string | null
  created_at: Date
}

export async function countDeploys(pool: PgPool | null): Promise<number> {
  if (!pool) return 0
  const { rows } = await pool.query<{ count: string }>(
    "select count(distinct bwam_mint)::text as count from deploys",
  )
  return Number(rows[0]?.count ?? 0)
}

export async function listDeploys(pool: PgPool | null, limit = 40): Promise<DeployRow[]> {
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

export async function latestTreasurySnapshot(pool: PgPool | null): Promise<TreasuryRow | null> {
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

// Convert SPL base units without losing precision to floating point.
export function tokenUnits(raw: string, decimals: number | null) {
  if (raw === "0") return "0"
  if (decimals == null || !Number.isInteger(decimals) || decimals < 0 || decimals > 255)
    return null
  const padded = raw.padStart(decimals + 1, "0")
  const split = padded.length - decimals
  const whole = BigInt(padded.slice(0, split)).toLocaleString("en-US")
  const part = padded.slice(split).replace(/0+$/, "")
  return part ? whole + "." + part : whole
}

export function burnAmounts(raw: string, decimals: number | null, supply: string | null) {
  const units = tokenUnits(raw, decimals)
  const amount = BigInt(raw)
  const base = BigInt(supply ?? "0")
  const percent =
    base > 0n && amount <= base
      ? amount > 0n && amount * 1000000n < base
        ? "<0.0001%"
        : (Number((amount * 1000000n) / base) / 10000).toString() + "%"
      : null
  return { units, percent }
}

const confirmed = `WITH receipts AS (
  SELECT DISTINCT ON (signature) * FROM burns
  WHERE signature IS NOT NULL AND signature <> '' AND tokens_burned ~ '^[0-9]+$'
  ORDER BY signature, created_at
)`

export async function burnReport(pool: PgPool, mint?: string, limit = 50) {
  const totals = await pool.query<{
    mint: string
    raw: string
    decimals: number | null
    supply: string | null
    spent: string
  }>(
    confirmed +
      `
    SELECT mint, sum(tokens_burned::numeric)::text AS raw,
      CASE WHEN min(mint_decimals)=max(mint_decimals) THEN max(mint_decimals) END AS decimals,
      CASE WHEN min(launch_supply)=max(launch_supply) THEN max(launch_supply)::text END AS supply,
      sum(lamports_spent)::text AS spent
    FROM receipts WHERE ($1::text IS NULL OR mint=$1) GROUP BY mint`,
    [mint || null],
  )
  const single = totals.rows.length === 1 ? totals.rows[0] : null
  const history = limit
    ? await pool.query<BurnRow>(
        confirmed +
          `
    SELECT id, mint, lamports_spent::text, tokens_burned, mint_decimals, signature, created_at
    FROM receipts WHERE ($1::text IS NULL OR mint=$1)
    ORDER BY created_at DESC LIMIT $2`,
        [mint || null, limit],
      )
    : null
  return {
    spent: totals.rows.reduce((sum, t) => sum + BigInt(t.spent), 0n).toString(),
    ...(single
      ? burnAmounts(single.raw, single.decimals, single.supply)
      : { units: totals.rows.length ? null : "0", percent: null }),
    rows: (history?.rows ?? []).map((row) => ({
      ...row,
      amount: tokenUnits(
        row.tokens_burned,
        row.mint_decimals ?? totals.rows.find((t) => t.mint === row.mint)?.decimals ?? null,
      ),
    })),
  }
}
