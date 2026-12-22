import Link from "next/link"
import { loadProfit } from "@echo/db"
import { Money, ProfitSummary } from "@/components/profit"
import { getServerDb } from "@/lib/db"
import { solPrice } from "@/lib/sol-price"

export const dynamic = "force-dynamic"
export const metadata = { title: "BWAM daily profit" }

export default async function ProfitPage({ searchParams }: { searchParams: { day?: string } }) {
  const today = new Date().toISOString().slice(0, 10)
  const value = searchParams.day
  const day = typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    value >= "2020-01-01" && value <= today && Number.isFinite(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value ? value : today
  const pool = getServerDb()
  const wallet = process.env.BWAM_WALLET || "bwamJzztZsepfkteWRChggmXuiiCQvpLqPietdNfSXa"
  const [data, quote] = await Promise.all([
    pool ? loadProfit(pool, wallet, [], day).catch(() => null) : null, solPrice(),
  ])
  const report = data && { ...data, quote }
  const rows = Object.entries(data?.positions ?? {})
    .filter(([, row]) => row.today !== null)
    .sort((a, b) => b[1].lastSale.localeCompare(a[1].lastSale))
  return (
    <div className="inner breakdown">
      <Link href="/dashboard" className="kicker">← Dashboard</Link>
      <h1>Daily breakdown</h1>
      <form className="pnl-date" action="/profit">
        <label htmlFor="day">Trading day (UTC)</label>
        <input type="date" id="day" name="day" min="2020-01-01" max={today} defaultValue={day} required />
        <button type="submit" className="button">Show day</button>
      </form>
      <ProfitSummary report={report} breakdown />
      <p className="snapshot">
        Snapshot at {new Date().toISOString().slice(11, 19)} UTC · Matched pump.fun sales only.
        {data?.unmatched ? " Excluded " + data.unmatched + (data.unmatched === 1 ? " launch" : " launches") + " with incomplete records." : ""}
      </p>
      <section className="panel">
        {rows.length && report ? (
          <div className="scroll">
            <table className="profit-history">
              <thead><tr><th>BWAM launch</th><th>Day P&amp;L (est.)</th><th>Last sale · UTC</th><th>Source</th></tr></thead>
              <tbody>{rows.map(([mint, row]) => (
                <tr key={mint}>
                  <td><strong>${row.symbol}</strong><br />
                    <a href={"https://solscan.io/token/" + mint} target="_blank" rel="noreferrer">
                      {mint.slice(0, 5)}…{mint.slice(-4)} ↗
                    </a>
                  </td>
                  <td><Money amount={Number(row.today)} report={report} /></td>
                  <td><span className="mobile-caption">Last sale · UTC </span>{row.lastSale.slice(11, 19)}</td>
                  <td>
                    <a href={"https://solscan.io/tx/" + row.launch} target="_blank" rel="noreferrer">Launch ↗</a>
                    <details className="pnl-sales">
                      <summary>{row.todaySales.length} sale{row.todaySales.length === 1 ? "" : "s"}</summary>
                      {row.todaySales.map((sig, i) => (
                        <a key={sig} href={"https://solscan.io/tx/" + sig} target="_blank" rel="noreferrer">
                          Sale {i + 1} ↗
                        </a>
                      ))}
                    </details>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="empty">{report ? "No matched sales recorded for this date." : "Trade data unavailable."}</p>}
      </section>
    </div>
  )
}
