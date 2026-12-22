import type { Activity, DashboardData } from "@echo/db"
import type { Report } from "../profit"

export type Snapshot = DashboardData & { quote: Report["quote"] }
export type View = "bwam" | "deploys" | "profits"

export const isoDay = () => new Date().toISOString().slice(0, 10)
export const short = (key: string) => key.slice(0, 5) + "…" + key.slice(-4)
export const clock = (stamp: string) => stamp.slice(11, 19)
export const tone = (value: number) => (value > 0 ? "pos" : value < 0 ? "neg" : "")
const count = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2,
  maximumFractionDigits: 4,
})
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" })

export function amount(value: number, price?: number, signed = true) {
  const units = Math.abs(value) / 1e9
  const sign = value < 0 ? "−" : signed && value > 0 ? "+" : ""
  const number = price ? dollars.format(units * price) : count.format(units) + " SOL"
  if (units && (price ? units * price < 0.005 : units < 0.00005)) {
    return sign + (price ? "<$0.01" : "<0.0001 SOL")
  }
  return sign + number
}

export function performance(rows: Activity[]) {
  const matched = rows.filter((r) => r.pnl !== null)
  const ranked = matched.slice().sort((a, b) => b.pnl! - a.pnl!)
  const wins = matched.filter((r) => r.pnl! > 0).length
  const losses = matched.filter((r) => r.pnl! < 0).length
  const flat = matched.length - wins - losses
  const events = matched
    .flatMap((r) => r.sales.map((s) => ({ at: Date.parse(s.at), delta: s.pnl })))
    .sort((a, b) => a.at - b.at)
  const points: { at: number; value: number }[] = []
  let total = 0
  for (const e of events) {
    total += e.delta
    const last = points.at(-1)
    if (last?.at === e.at) last.value = total
    else points.push({ at: e.at, value: total })
  }
  return {
    points,
    total,
    wins,
    losses,
    flat,
    count: matched.length,
    best: ranked[0],
    worst: ranked.at(-1),
    sales: events.length,
  }
}

export function download(rows: Activity[], view: View, snapshot: Snapshot) {
  const csv = [
    [
      "Day (UTC)",
      "Symbol",
      "Name",
      "Launch UTC",
      "Status",
      "BWAM mint",
      "Mint",
      "Spend SOL (est.)",
      "Day P&L SOL",
      "Day P&L USD (spot)",
      "SOL/USD",
      "Day sales",
      "Source transaction",
      "Deployment transaction",
      "Sale transactions",
    ],
    ...rows.map((r) => [
      snapshot.day,
      r.symbol,
      r.name,
      r.at,
      r.status,
      r.sourceMint,
      r.mint || "",
      r.spend === null ? "" : r.spend / 1e9,
      r.pnl === null ? "" : r.pnl / 1e9,
      !snapshot.quote || r.pnl === null ? "" : ((r.pnl / 1e9) * snapshot.quote.usd).toFixed(2),
      snapshot.quote?.usd ?? "",
      r.sales.length,
      r.sourceTx,
      r.tx ?? "",
      r.sales.map((s) => s.signature).join(" "),
    ]),
  ]
  // Untrusted token metadata must stay text when opened in a spreadsheet.
  const lines = csv
    .map((row) =>
      row
        .map((v) => {
          const safe = typeof v === "string" && /^\s*[=+@-]/.test(v) ? "'" + v : String(v)
          return '"' + safe.replaceAll('"', '""') + '"'
        })
        .join(","),
    )
    .join("\r\n")
  const url = URL.createObjectURL(
    new Blob(["\ufeff" + lines], { type: "text/csv;charset=utf-8" }),
  )
  const a = document.createElement("a")
  a.href = url
  a.download = view + "-" + snapshot.day + ".csv"
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), 4000)
}
