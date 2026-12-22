import type { launchFlags } from "./writes.js"
import type { PgPool } from "./pool.js"
import { burnReport } from "./reads.js"
import { loadProfit, type TradeReceipt } from "./profit.js"

export type Activity = {
  flags: ReturnType<typeof launchFlags> | null
  feeMirror: string | null
  id: string
  name: string
  symbol: string
  sourceMint: string
  sourceTx: string
  mint: string | null
  tx: string | null
  at: string
  status: string
  spend: number | null
  latency: number | null
  pnl: number | null
  sales: TradeReceipt[]
  remaining: number | null
}

type Launch = {
  launch_flags: Activity["flags"]
  fee_state: string | null
  id: string
  name: string
  symbol: string
  bwam_signature: string
  bwam_mint: string
  our_signature: string | null
  our_mint: string | null
  created_at: Date
  status: string
  dev_buy_lamports: string
  detect_to_send_ms: number | null
}

type Sale = {
  mint: string
  signature: string
  created_at: Date
  net: string
  basis: string
  remaining: string | null
}

const range =
  "created_at >= $1::timestamptz AND created_at < $1::timestamptz + interval '24 hours'"

export async function loadDashboard(pool: PgPool, wallet: string, day: string, mint?: string) {
  const since = day + "T00:00:00Z"
  const [launches, sales, treasury, burns, status, profit] = await Promise.all([
    pool.query<Launch>(
      `SELECT id, name, symbol, bwam_signature, bwam_mint, our_signature, our_mint,
         created_at, status, dev_buy_lamports, detect_to_send_ms, launch_flags,
         (SELECT state FROM fee_mirrors WHERE mint=deploys.our_mint) AS fee_state
       FROM deploys WHERE (${range})
         OR (status='detected' AND bwam_mint IN (
           SELECT mint FROM bwam_trades WHERE wallet=$2 AND chain_time >= $1::timestamptz
             AND chain_time < $1::timestamptz + interval '24 hours' AND net_lamports > 0))
         OR our_mint IN (SELECT mint FROM sells WHERE ${range})
       ORDER BY created_at DESC, id`,
      [since, wallet],
    ),
    pool.query<Sale>(
      `SELECT DISTINCT ON(signature) mint, signature, created_at,
          sol_received_lamports AS net, basis_lamports AS basis, remaining_percent AS remaining
       FROM sells WHERE ${range} AND signature IS NOT NULL AND basis_lamports IS NOT NULL
       ORDER BY signature, created_at`,
      [since],
    ),
    pool.query<{ balance: string; budget: string; reserve: string; recorded_at: Date }>(
      `SELECT balance_lamports AS balance, available_for_dev_buy_lamports AS budget,
          retainer_lamports AS reserve, recorded_at FROM treasury_snapshots
        WHERE recorded_at < $1::timestamptz + interval '24 hours'
        ORDER BY recorded_at DESC LIMIT 1`,
      [since],
    ),
    burnReport(pool, mint, 0),
    pool.query<{ key: string; active: boolean; updated_at: Date }>(
      `SELECT key, updated_at, updated_at > now() - interval '45 seconds' AS active
         FROM settings WHERE key IN ($1,$2) ORDER BY updated_at DESC LIMIT 1`,
      ["observer:" + wallet, "trading:" + wallet],
    ),
    loadProfit(pool, wallet, [], day),
  ])
  const recorded = new Map<string, Sale[]>()
  for (const sale of sales.rows.sort(
    (a, b) => a.created_at.valueOf() - b.created_at.valueOf(),
  )) {
    const items = recorded.get(sale.mint) ?? []
    items.push(sale)
    recorded.set(sale.mint, items)
  }
  const bwam: Activity[] = [],
    dwam: Activity[] = []
  const seen = new Set<string>()
  for (const row of launches.rows) {
    const common = {
      id: row.id,
      name: row.name,
      symbol: row.symbol,
      at: row.created_at.toISOString(),
      sourceMint: row.bwam_mint,
      sourceTx: row.bwam_signature,
      flags: row.launch_flags,
      feeMirror: row.fee_state,
    }
    if (row.status === "detected") {
      if (seen.has(row.bwam_mint)) continue
      seen.add(row.bwam_mint)
      const p = profit.positions[row.bwam_mint]
      if (!common.at.startsWith(day) && p?.today == null) continue
      bwam.push({
        ...common,
        mint: row.bwam_mint,
        tx: row.bwam_signature,
        spend:
          row.launch_flags && row.launch_flags.pair !== "SOL"
            ? null
            : Number(row.dev_buy_lamports),
        latency: null,
        remaining: null,
        status: !p
          ? profit.syncing
            ? "syncing"
            : "unmatched"
          : p.today === null
            ? "no sales"
            : p.open
              ? "partial"
              : "closed",
        pnl: p?.today == null ? null : Number(p.today),
        sales: p?.receipts ?? [],
      })
      continue
    }
    const confirmed = !!row.our_signature && !!row.our_mint && row.status === "cloned"
    const fills = confirmed ? (recorded.get(row.our_mint!) ?? []) : []
    const receipts = fills.map((s) => ({
      at: s.created_at.toISOString(),
      net: Number(s.net),
      pnl: Number(BigInt(s.net) - BigInt(s.basis)),
      signature: s.signature,
    }))
    const remaining = fills.at(-1)?.remaining
    dwam.push({
      ...common,
      mint: row.our_mint,
      tx: row.our_signature,
      spend: confirmed ? Number(row.dev_buy_lamports) : null,
      latency: confirmed ? row.detect_to_send_ms : null,
      status: confirmed ? "deployed" : row.status.replaceAll("_", " "),
      sales: receipts,
      remaining: remaining == null ? null : Number(remaining),
      pnl: receipts.length ? receipts.reduce((s, r) => s + r.pnl, 0) : null,
    })
  }
  const worker = status.rows[0]
  return {
    day,
    bwam,
    dwam,
    syncing: profit.syncing,
    unmatched: profit.unmatched,
    treasury: treasury.rows[0]
      ? {
          ...treasury.rows[0],
          recorded_at: treasury.rows[0].recorded_at.toISOString(),
        }
      : null,
    burns: { spent: burns.spent, units: burns.units, percent: burns.percent },
    monitoring: !!worker?.active,
    dry: worker ? worker.key.startsWith("observer:") : null,
    updated: worker?.updated_at.toISOString() ?? null,
    asOf: new Date().toISOString(),
  }
}

export type DashboardData = Awaited<ReturnType<typeof loadDashboard>>
