import Link from "next/link"
export type LaunchProfit = {
  pnl: string | null
  sales: string[]
  open: boolean
}

export type Report = {
  daily: string | null
  launches: number
  syncing: boolean
  unmatched: number
  day: string
  quote: { usd: number; source: string; at: number } | null
}

const usd = new Intl.NumberFormat("en-US", {
  style: "currency", currency: "USD", signDisplay: "exceptZero",
})
const sol = new Intl.NumberFormat("en-US", {
  minimumFractionDigits: 2, maximumFractionDigits: 4, signDisplay: "exceptZero",
})

export function Money({ amount, report }: { amount: number; report: Report }) {
  const value = amount / 1e9
  const price = report.quote?.usd
  return (
    <span className={"pnl-money " + (value > 0 ? "gain" : value < 0 ? "loss" : "")}>
      <strong>{sol.format(value)} SOL</strong>
      <small>{price ? usd.format(value * price) : "USD unavailable"}</small>
    </span>
  )
}

export function LaunchResult({ trade, report }: {
  trade?: LaunchProfit | null
  report?: Report | null
}) {
  if (!report || !trade) return <small>{report?.syncing ? "Syncing" : "Unmatched"}</small>
  if (trade.pnl === null) return <small>No sales yet</small>
  return <Money amount={Number(trade.pnl)} report={report} />
}

export function ProfitSummary({ report, offline = false, breakdown = false }: { breakdown?: boolean; report?: Report | null; offline?: boolean }) {
  if (!report) return <p className="pnl-note">BWAM profit data unavailable.</p>
  const { daily, launches, syncing, quote } = report
  return (
    <div className="pnl-summary">
      <div className="pnl-heading">
        <div>
          <b>BWAM realized P&amp;L</b>
          <small>{breakdown ? report.day : "Today"} · UTC{offline ? " · Last update" : ""}{syncing ? " · Partial history" : ""}</small>
        </div>
        {daily !== null ? <Money amount={Number(daily)} report={report} /> :
          <small>{syncing ? "Syncing trades…" : "No matched sales"}</small>}
      </div>
      <details>
        <summary>{launches} launch{launches === 1 ? "" : "es"} with matched sales · How it’s calculated</summary>
        <p>
          Estimated trading profit or loss for the tracked BWAM wallet. Today includes
          sales since midnight UTC, across all tracked launches. The feed shows lifetime results. The daily breakdown counts only sales on the selected date. We subtract their average purchase
          cost from sale proceeds using net SOL and wrapped SOL changes, including
          fees in those transactions. Unsold tokens, unmatched trades and separate
          creator fees are excluded. Other payments in the same transaction can affect estimates.
        </p>
        {syncing && <p>Earlier trades are still loading. Totals may change.</p>}
        <p>{quote ? "USD at " + quote.source + " spot, $" + quote.usd.toFixed(2) +
          " per SOL at " + new Date(quote.at).toISOString().slice(11,16) + " UTC." :
          "USD pricing is temporarily unavailable."}</p>
      </details>
      {!breakdown && <Link className="pnl-link" href={"/profit?day=" + report.day}>Daily breakdown →</Link>}
    </div>
  )
}
