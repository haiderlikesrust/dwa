import { burnReport } from "@echo/db"
import { getServerDb, mainMint } from "@/lib/db"
import { lamportsToSol, compactSupply } from "@/lib/utils"
import { Icon, Stats } from "@/components/icon"

export const dynamic = "force-dynamic"
export const metadata = { title: "Burn tracker" }

export default async function Burns() {
  const pool = getServerDb()
  const data = pool
    ? await burnReport(pool, mainMint()).catch(() => null)
    : null
  const rows = data?.rows ?? []
  const latest = rows[0]
  return (
    <div className="inner">
      <div className="kicker">Main token buybacks</div>
      <h1>Burn tracker</h1>
      {data && (
        <Stats
          items={[
            [
              "flame",
              "Total reinvested",
              lamportsToSol(data.spent),
              "SOL",
            ],
            [
              "supply", "Supply burned", compactSupply(data.units),
              data.percent ? "$DWAM · " + data.percent : "$DWAM",
            ],
            [
              "wallet",
              "Latest buyback",
              latest ? lamportsToSol(latest.lamports_spent) : "—",
              "SOL",
            ],
            [
              "pulse",
              "Last burn · UTC",
              latest ? latest.created_at.toISOString().slice(0, 10) : "—",
            ],
          ]}
        />
      )}
      {data && <p className="snapshot">Confirmed DWAM buyback burns only. {data.percent && data.units + " $DWAM burned · " + data.percent + " of launch supply."}</p>}
      <section className="panel">
        <div className="toolbar">
          <h2>Burn history</h2>
          <small>Latest 50 records</small>
        </div>
        {rows.length ? (
          <div className="scroll">
            <table className="burn-history">
              <thead>
                <tr>
                  <th>Time (UTC)</th>
                  <th>Mint</th>
                  <th>Tokens burned</th>
                  <th>SOL spent</th>
                  <th>Transaction</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={r.id}>
                    <td>
                      {r.created_at
                        .toISOString()
                        .slice(0, 16)
                        .replace("T", " ")}<span className="mobile-caption"> UTC</span>
                    </td>
                    <td>
                      <a
                        href={"https://solscan.io/token/" + r.mint}
                        target="_blank"
                        rel="noreferrer"
                      >
                        {r.mint.slice(0, 6)}…{r.mint.slice(-5)} ↗
                      </a>
                    </td>
                    <td><span className="mobile-caption">Tokens burned</span>{r.amount ?? "—"}</td>
                    <td><span className="mobile-caption">SOL spent</span>{lamportsToSol(r.lamports_spent)}</td>
                    <td>
                      {r.signature ? (
                        <a
                          href={"https://solscan.io/tx/" + r.signature}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Solscan ↗
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <Icon name="flame" />
            <h3>
              {data ? "No burns recorded yet" : "Burn history unavailable"}
            </h3>
            <p>Recorded buybacks and burn transactions will appear here.</p>
          </div>
        )}
      </section>
    </div>
  )
}
