import { latestTreasurySnapshot, listDeploys } from "@echo/db"
import { NextResponse } from "next/server"
import { getServerDb } from "@/lib/db"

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
    const [rows, treasury] = await Promise.all([
      listDeploys(pool, 40),
      latestTreasurySnapshot(pool),
    ])
    const deploys = rows.map((row) => ({
      ...row,
      dev_buy_lamports: Number(row.dev_buy_lamports),
    }))
    return NextResponse.json({ deploys, treasury, connected: true })
  } catch {
    return NextResponse.json({ connected: false, deploys: [] }, { status: 503 })
  }
}
