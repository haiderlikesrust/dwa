import type { PgPool } from "./pool.js"

type Trade = {
  signature: string
  mint: string
  launch: string
  slot: string
  chain_time: Date
  before_tokens: string
  after_tokens: string
  net_lamports: string
}

// Use the actual token inventory to order trades within one Solana slot.
// A missing buy, transfer, or ambiguous sequence invalidates that mint.
export function profitReport(rows: Trade[], day: string) {
  const groups = new Map<string, Trade[]>()
  for (const row of rows) {
    const bucket = groups.get(row.mint) ?? []
    bucket.push(row)
    groups.set(row.mint, bucket)
  }
  const positions: Record<string, {
    pnl: string | null
    open: boolean
    sales: string[]
  }> = {}
  let daily = 0n, launches = 0, unmatched = 0
  for (const [mint, trades] of groups) {
    let units = 0n, cost = 0n, profit = 0n, today = 0n
    let valid = true, soldToday = false
    const sales: string[] = []
    let index = 0
    while (index < trades.length && valid) {
      const slot = trades[index]!.slot
      const batch: Trade[] = []
      while (trades[index]?.slot === slot) batch.push(trades[index++]!)
      while (batch.length) {
        const matches = batch.filter(r => BigInt(r.before_tokens) === units &&
          (units !== 0n || sales.length > 0 || r.signature === r.launch))
        if (matches.length !== 1) {
          valid = false
          break
        }
        const row = matches[0]!
        batch.splice(batch.indexOf(row), 1)
        const after = BigInt(row.after_tokens)
        const net = BigInt(row.net_lamports)
        if (after > units) {
          cost -= net
        } else {
          const basis = cost * (units - after) / units
          cost -= basis
          const realized = net - basis
          profit += realized
          sales.push(row.signature)
          if (row.chain_time.toISOString().slice(0, 10) === day) {
            today += realized
            soldToday = true
          }
        }
        units = after
      }
    }
    if (!valid) {
      unmatched++
      continue
    }
    if (soldToday) {
      daily += today
      launches++
    }
    positions[mint] = { pnl: sales.length ? profit.toString() : null, open: units > 0n, sales }
  }
  return { positions, day, daily: launches ? daily.toString() : null, launches, unmatched }
}

export async function loadProfit(pool: PgPool, wallet: string, mints: string[]) {
  const day = new Date().toISOString().slice(0, 10)
  const { rows } = await pool.query<Trade>(
    `SELECT t.*, d.bwam_signature AS launch
     FROM bwam_trades t
     JOIN LATERAL (
       SELECT bwam_signature FROM deploys
       WHERE status='detected' AND bwam_mint=t.mint ORDER BY created_at LIMIT 1
     ) d ON true
     WHERE t.wallet=$1 AND (t.mint=ANY($2::text[]) OR t.mint IN (
       SELECT mint FROM bwam_trades WHERE wallet=$1 AND chain_time >= $3::timestamptz
     ))
     ORDER BY t.slot`, [wallet, mints, day + "T00:00:00Z"],
  )
  const { positions, ...summary } = profitReport(rows, day)
  const history = await pool.query(
    "SELECT value->>'done' AS done FROM settings WHERE key=$1",
    ["history:" + wallet],
  )
  return {
    positions: Object.fromEntries(mints.map(mint => [mint, positions[mint]])),
    ...summary,
    syncing: history.rows[0]?.done !== "true",
  }
}
