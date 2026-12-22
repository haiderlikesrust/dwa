import { loadDashboard } from "@echo/db"
import { NextResponse } from "next/server"
import { getServerDb, mainMint } from "@/lib/db"
import { solPrice } from "@/lib/sol-price"

export const dynamic = "force-dynamic"

// Share a short-lived snapshot between viewers. Never return database errors.
const cache = new Map<string, { until: number; result: Promise<string> }>()

async function snapshot(day: string) {
  const db = getServerDb()
  if (!db) throw new Error("Database unavailable")
  const wallet = process.env.BWAM_WALLET || "bwamJzztZsepfkteWRChggmXuiiCQvpLqPietdNfSXa"
  const [data, quote] = await Promise.all([
    loadDashboard(db, wallet, day, mainMint()),
    solPrice(),
  ])
  return JSON.stringify({ ...data, quote })
}

export async function GET(request: Request) {
  const today = new Date().toISOString().slice(0, 10)
  const day = new URL(request.url).searchParams.get("day") ?? today
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(day) ||
    day > today ||
    day < "2020-01-01" ||
    !Number.isFinite(Date.parse(day)) ||
    new Date(day).toISOString().slice(0, 10) !== day
  ) {
    return NextResponse.json({ error: "Invalid date" }, { status: 400 })
  }
  try {
    let entry = cache.get(day)
    if (!entry || entry.until <= Date.now()) {
      if (cache.size >= 12) cache.delete(cache.keys().next().value!)
      entry = { until: Date.now() + 2500, result: snapshot(day) }
      cache.set(day, entry)
    }
    return new Response(await entry.result, {
      headers: { "Content-Type": "application/json", "Cache-Control": "no-store" },
    })
  } catch {
    cache.delete(day)
    return NextResponse.json({ error: "Data unavailable" }, { status: 503 })
  }
}
