import type { PgPool } from "./pool.js"

export type TradeReceipt = {
  at: string
  net: number
  pnl: number
  signature: string
}

type Trade = {
  signature: string
  mint: string
  launch: string
  symbol: string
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
  const positions: Record<
    string,
    {
      pnl: string | null
      today: string | null
      symbol: string
      launch: string
      lastSale: string
      todaySales: string[]
      receipts: TradeReceipt[]
      open: boolean
      sales: string[]
    }
  > = {}
  let daily = 0n,
    launches = 0,
    unmatched = 0
  for (const [mint, trades] of groups) {
    let units = 0n,
      cost = 0n,
      profit = 0n,
      today = 0n
    let valid = true,
      soldToday = false
    const sales: string[] = []
    const receipts: TradeReceipt[] = []
    const todaySales: string[] = []
    let lastSale = ""
    let index = 0
    while (index < trades.length && valid) {
      const slot = trades[index]!.slot
      const batch: Trade[] = []
      while (trades[index]?.slot === slot) batch.push(trades[index++]!)
      while (batch.length) {
        const matches = batch.filter(
          (r) =>
            BigInt(r.before_tokens) === units &&
            (units !== 0n || sales.length > 0 || r.signature === r.launch),
        )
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
          const basis = (cost * (units - after)) / units
          cost -= basis
          const realized = net - basis
          profit += realized
          sales.push(row.signature)
          if (row.chain_time.toISOString().slice(0, 10) === day) {
            receipts.push({
              at: row.chain_time.toISOString(),
              net: Number(net),
              pnl: Number(realized),
              signature: row.signature,
            })
            today += realized
            todaySales.push(row.signature)
            lastSale = row.chain_time.toISOString()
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
    positions[mint] = {
      today: soldToday ? today.toString() : null,
      todaySales,
      lastSale,
      receipts,
      symbol: trades[0]!.symbol,
      launch: trades[0]!.launch,
      pnl: sales.length ? profit.toString() : null,
      open: units > 0n,
      sales,
    }
  }
  return { positions, day, daily: launches ? daily.toString() : null, launches, unmatched }
}

export async function loadProfit(
  pool: PgPool,
  wallet: string,
  mints: string[],
  day = new Date().toISOString().slice(0, 10),
) {
  const { rows } = await pool.query<Trade>(
    `SELECT t.*, d.symbol, d.bwam_signature AS launch
     FROM bwam_trades t
     JOIN LATERAL (
       SELECT bwam_signature, symbol FROM deploys
       WHERE status='detected' AND bwam_mint=t.mint ORDER BY created_at LIMIT 1
     ) d ON true
     WHERE t.wallet=$1 AND t.chain_time < $3::timestamptz + interval '24 hours'
       AND (t.mint=ANY($2::text[]) OR t.mint IN (
       SELECT mint FROM bwam_trades WHERE wallet=$1 AND chain_time >= $3::timestamptz AND chain_time < $3::timestamptz + interval '24 hours'
     ))
     ORDER BY t.slot`,
    [wallet, mints, day + "T00:00:00Z"],
  )
  const { positions, ...summary } = profitReport(rows, day)
  const history = await pool.query("SELECT value->>'done' AS done FROM settings WHERE key=$1", [
    "history:" + wallet,
  ])
  return {
    positions,
    ...summary,
    syncing: history.rows[0]?.done !== "true",
  }
}
