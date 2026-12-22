"use client"

import Link from "next/link"
import type { HomeStats } from "@/lib/db"
import { lamportsToSol, compactSupply } from "@/lib/utils"
import { Icon, Stats } from "./icon"
import { LaunchResult, ProfitSummary, type LaunchProfit, type Report } from "./profit"
import { useEffect, useState } from "react"
import { Minus, Plus } from "lucide-react"

const guide = [
  ["Watch for launches", "DWAM monitors the BWAM wallet for new tokens created on pump.fun."],
  [
    "Mirror the token",
    "Each mirror gets a separate mint with the original metadata. The initial buy is limited by the available treasury budget.",
  ],
  [
    "Sell in stages",
    "The default strategy sells 25% of the original position at 1.5×, another 25% at 2× and the remaining 50% at 3×.",
  ],
  [
    "Buy back and burn",
    "When a main token is configured, the bot uses eligible proceeds to buy it and burn the purchased tokens.",
  ],
]

type Launch = {
  profit: LaunchProfit | null
  bwam_signature: string
  bwam_mint: string
  name: string
  symbol: string
  created_at: string
  status: string
}

function LaunchList({ onStats }: { onStats: (stats: HomeStats) => void }) {
  const [report, setReport] = useState<Report | null>(null)
  const [rows, setRows] = useState<Launch[]>()
  const [failed, setFailed] = useState(false)
  const [active, setActive] = useState(false)
  const [now, setNow] = useState(0)

  useEffect(() => {
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    const controller = new AbortController()
    async function refresh() {
      try {
        const res = await fetch("/api/deploys", {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(10000)]),
          cache: "no-store",
        })
        if (!res.ok) throw new Error()
        const data = await res.json()
        if (!data.connected) throw new Error()
        if (stopped) return
        if (data.stats) onStats(data.stats)
        setReport(data.profit)
        setRows(data.deploys.filter((row: Launch) => row.status === "detected").slice(0, 4))
        setActive(data.observer?.active === true)
        setFailed(false)
      } catch {
        if (!stopped) setFailed(true)
      } finally {
        if (!stopped) {
          setNow(Date.now())
          timer = setTimeout(refresh, 15000)
        }
      }
    }
    void refresh()
    return () => {
      stopped = true
      controller.abort()
      clearTimeout(timer)
    }
  }, [onStats])

  return (
    <aside className="launches" aria-label="Recent BWAM launches">
      <div className="launch-title">
        <h3>BWAM launches</h3>
        <small className={active && !failed ? "monitoring" : ""}>
          {failed ? "Offline" : !rows ? "Connecting" : active ? "Live · Dry run" : "Recent"}
        </small>
      </div>
      {rows && <ProfitSummary report={report} offline={failed || !active} />}
      {rows?.length ? (
        rows.map((row) => {
          const minutes = Math.max(0, Math.floor((now - Date.parse(row.created_at)) / 60000))
          const age =
            minutes < 1
              ? "Just now"
              : minutes < 60
                ? minutes + "m ago"
                : minutes < 1440
                  ? Math.floor(minutes / 60) + "h ago"
                  : Math.floor(minutes / 1440) + "d ago"
          const mint = row.bwam_mint
          return (
            <a
              key={row.bwam_signature}
              className="launch-row"
              href={"https://solscan.io/tx/" + row.bwam_signature}
              target="_blank"
              rel="noreferrer"
              title={"View " + row.name + " on Solscan"}
            >
              <span
                className="token-letter"
                style={{
                  backgroundColor: "hsl(" + (174 + (mint.charCodeAt(0) % 108)) + " 80% 94%)",
                }}
                aria-hidden="true"
              >
                {Array.from(row.symbol)[0]?.toUpperCase()}
              </span>
              <span className="token-info">
                <b dir="auto">${row.symbol}</b>
                <small>
                  {mint.slice(0, 4)}…{mint.slice(-3)} · {age}
                </small>
              </span>
              <LaunchResult trade={row.profit} report={report} />
              <Icon name="external" />
            </a>
          )
        })
      ) : (
        <p className="launch-empty">
          {failed
            ? "Feed unavailable. Retrying…"
            : rows
              ? "Waiting for the first launch."
              : "Loading recent launches…"}
        </p>
      )}
      <Link href="/dashboard" className="launch-all">
        View all launches <Icon name="arrow" />
      </Link>
    </aside>
  )
}

export function LaunchGuide({ initialStats }: { initialStats: HomeStats | null }) {
  const [stats, setStats] = useState(initialStats)
  const [expanded, setExpanded] = useState<number | null>(0)
  return (
    <>
      {stats && (
        <Stats
          items={[
            ["layers", "Deploys tracked", stats.count.toLocaleString("en-US")],
            [
              "wallet",
              "Dev buy budget",
              stats.budget === null ? "—" : lamportsToSol(stats.budget),
              "SOL",
            ],
            ["flame", "Buyback spend", lamportsToSol(stats.spent), "SOL"],
            [
              "supply",
              "Supply burned",
              compactSupply(stats.burned),
              stats.percent ? "$DWAM · " + stats.percent : "$DWAM",
            ],
          ]}
        />
      )}
      <section id="how">
        <div>
          <h2>How it works</h2>
          {guide.map(([title, body], i) => (
            <div className="entry" key={title}>
              <h3>
                <button
                  aria-expanded={expanded === i}
                  aria-controls={"guide-" + i}
                  onClick={() => setExpanded(expanded === i ? null : i)}
                >
                  <span>0{i + 1}</span>
                  {title}
                  {expanded === i ? <Minus size={18} /> : <Plus size={18} />}
                </button>
              </h3>
              <p id={"guide-" + i} hidden={expanded !== i}>
                {body}
              </p>
            </div>
          ))}
        </div>
        <LaunchList onStats={setStats} />
      </section>
    </>
  )
}
