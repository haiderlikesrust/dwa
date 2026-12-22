import { solPrice } from "@/lib/sol-price"
import { listDeploys, loadProfit } from "@echo/db"
import { NextResponse } from "next/server"
import { getServerDb, homeStats } from "@/lib/db"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const pool = getServerDb()
    if (!pool)
      return NextResponse.json({
        deploys: [],
        treasury: null,
        connected: false,
      })
    const wallet =
      process.env.BWAM_WALLET || "bwamJzztZsepfkteWRChggmXuiiCQvpLqPietdNfSXa"
    const [rows, totals, observer] = await Promise.all([
      listDeploys(pool, 40),
      homeStats(pool),
      pool.query<{ updated_at: Date; active: boolean }>(
        "SELECT updated_at, updated_at > now() - interval '45 seconds' AS active FROM settings WHERE key=$1",
        ["observer:" + wallet],
      ),
    ])
    const [report, quote] = await Promise.all([
      loadProfit(pool, wallet, rows.map(row => row.bwam_mint)).catch(() => null),
      solPrice(),
    ])
    const deploys = rows.map((row) => {
      const p = report?.positions[row.bwam_mint]
      return {
        ...row,
        profit: p ? { pnl: p.pnl, open: p.open, sales: p.sales } : null,
        dev_buy_lamports: Number(row.dev_buy_lamports),
      }
    })
    return NextResponse.json({
      deploys,
      treasury: totals.treasury,
      stats: totals.stats,
      connected: true,
      profit: report ? {
        day: report.day,
        daily: report.daily,
        launches: report.launches,
        syncing: report.syncing,
        unmatched: report.unmatched,
        quote,
      } : null,
      observer: observer.rows[0] ?? null,
    })
  } catch {
    return NextResponse.json({ connected: false, deploys: [] }, { status: 503 })
  }
}
