import { useId, useState } from "react"
import Link from "next/link"
import {
  ArrowDownRight,
  ArrowUpRight,
  ChartNoAxesCombined,
  ChevronRight,
  Flame,
  Info,
  Layers3,
  Timer,
  Wallet,
} from "lucide-react"
import type { Activity } from "@echo/db"
import { amount, clock, performance, tone, type Snapshot } from "./metrics"
import { compactSupply } from "@/lib/utils"

type Stats = ReturnType<typeof performance>
type Pick = (row: Activity) => void

function Curve({
  stats,
  data,
  price,
  partial,
}: {
  partial: boolean
  stats: Stats
  data: Snapshot
  price?: number
}) {
  const [cursor, setCursor] = useState<number | null>(null)
  const gradient = useId().replaceAll(":", "")
  const points = stats.points
  if (!points.length)
    return (
      <div className="plot-blank">
        <ChartNoAxesCombined size={30} />
        No matched sales on this day
      </div>
    )
  const midnight = Date.parse(data.day)
  const end = Math.max(midnight + 1000, Math.min(Date.parse(data.asOf), midnight + 86400000))
  const start = partial
    ? Math.max(midnight, Math.min(end - 60000, points[0].at - 60000))
    : midnight
  const x = (ms: number) => Math.max(0, Math.min(100, ((ms - start) / (end - start)) * 100))
  const factor = (price || 1) / 1e9
  const values = points.map((p) => p.value * factor)
  const min = Math.min(0, ...values)
  const max = Math.max(0, ...values)
  const spacing = (max - min || 1) / 4
  const pow = 10 ** Math.floor(Math.log10(spacing))
  const step = (Math.ceil((spacing / pow) * 2) / 2) * pow
  const low = Math.floor(min / step) * step
  const lines = Math.max(1, Math.ceil(max / step) - Math.floor(min / step))
  const y = (v: number) => 100 - ((v - low) / (step * lines)) * 100
  const path = points.map((p, i) => "H" + x(p.at) + "V" + y(values[i])).join(" ")
  const stroke = "M0 " + y(0) + path + "H100"
  const index = cursor == null ? null : Math.min(cursor, points.length - 1)
  const active = points[index ?? points.length - 1]
  const left = index == null ? 100 : x(active.at)
  const top = y(active.value * factor)
  function inspect(e: React.PointerEvent<HTMLDivElement>) {
    const box = e.currentTarget.getBoundingClientRect()
    const at = start + ((e.clientX - box.left) / box.width) * (end - start)
    const i = points.findIndex((p) => p.at > at)
    setCursor(i < 0 ? points.length - 1 : Math.max(0, i - 1))
  }
  return (
    <div className="plot">
      <div
        className="plot-area"
        onPointerMove={inspect}
        onPointerDown={inspect}
        onPointerLeave={(e) => {
          if (e.pointerType !== "touch") setCursor(null)
        }}
        onBlur={() => setCursor(null)}
        onFocus={() => setCursor((current) => current ?? points.length - 1)}
        onKeyDown={(e) => {
          if (e.key === "Escape") return setCursor(null)
          if (!["ArrowRight", "ArrowLeft", "Home", "End"].includes(e.key)) return
          e.preventDefault()
          setCursor(
            e.key === "Home"
              ? 0
              : e.key === "End"
                ? points.length - 1
                : Math.max(
                    0,
                    Math.min(
                      points.length - 1,
                      (index ?? points.length - 1) + (e.key === "ArrowRight" ? 1 : -1),
                    ),
                  ),
          )
        }}
        tabIndex={0}
        role="slider"
        aria-label="Cumulative realized profit at each sale time"
        aria-valuenow={index ?? points.length - 1}
        aria-valuemin={0}
        aria-valuemax={points.length - 1}
        aria-valuetext={
          clock(new Date(active.at).toISOString()) + " UTC " + amount(active.value, price)
        }
      >
        {Array.from({ length: lines + 1 }, (_, i) => {
          const v = low + i * step
          return (
            <div key={i} className="plot-line" style={{ bottom: (100 * i) / lines + "%" }}>
              <span>
                {price ? "$" : ""}
                {v.toLocaleString("en-US", {
                  notation: "compact",
                  maximumFractionDigits: Math.max(
                    1,
                    Math.min(8, 1 - Math.floor(Math.log10(step))),
                  ),
                })}
              </span>
            </div>
          )
        })}
        <svg viewBox="0 0 100 100" preserveAspectRatio="none" aria-hidden="true">
          <defs>
            <linearGradient id={gradient} x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#3868ff" stopOpacity=".24" />
              <stop offset="100%" stopColor="#3868ff" stopOpacity=".01" />
            </linearGradient>
          </defs>
          <path d={stroke + "V100H0Z"} fill={"url(#" + gradient + ")"} />
          <path
            d={stroke}
            fill="none"
            stroke="#345fdf"
            strokeWidth="2.4"
            vectorEffect="non-scaling-stroke"
            strokeLinejoin="round"
          />
        </svg>
        {index !== null && (
          <>
            <i className="crosshair" style={{ left: left + "%" }} />
            <span
              className="plot-tip"
              style={{
                left: "clamp(69px," + left + "%,100% - 69px)",
                top: top < 50 ? "63%" : "8%",
              }}
            >
              {clock(new Date(active.at).toISOString())} UTC
              <strong>{amount(active.value, price)}</strong>
            </span>
          </>
        )}
        <i className="plot-point" style={{ left: left + "%", top: top + "%" }} />
        {[0, 1, 2, 3, 4].map((n) => (
          <span key={n} className="plot-time" style={{ left: n * 25 + "%" }}>
            {n === 4 && end === midnight + 86400000
              ? "24:00"
              : new Date(start + ((end - start) * n) / 4).toISOString().slice(11, 16)}
          </span>
        ))}
      </div>
    </div>
  )
}

function Outcomes({ stats, pick }: { stats: Stats; pick: Pick }) {
  const { wins, losses, flat, count, best, worst } = stats
  const pct = count ? (wins / count) * 100 : 0
  const parts = [
    ["Profitable", wins, "#12977b"],
    ["Loss", losses, "#ee786e"],
    ["Break-even", flat, "#b6c2d7"],
  ] as const
  let offset = 0
  return (
    <section className="dash-box outcomes">
      <h2>Launch outcomes</h2>
      <div className="outcome-main">
        <div className="ring-rate">
          <svg viewBox="0 0 112 112" aria-hidden="true">
            {parts.map(([label, n, c]) => {
              const fraction = count ? (n / count) * 100 : 0
              const from = offset
              offset += fraction
              return fraction ? (
                <circle
                  key={label}
                  cx="56"
                  cy="56"
                  r="49"
                  fill="none"
                  stroke={c}
                  pathLength="100"
                  strokeWidth="11"
                  strokeDasharray={
                    Math.max(0.1, fraction - (fraction === 100 ? 0 : 0.75)) + " 100"
                  }
                  strokeDashoffset={-from}
                  transform="rotate(-90 56 56)"
                />
              ) : null
            })}
          </svg>
          <div>
            <b>{pct.toFixed(1)}%</b>
            <span>Win rate</span>
          </div>
        </div>
        <div className="legend">
          {parts.map(([label, n, c]) => (
            <div key={label}>
              <i style={{ background: c }} />
              {label}
              <strong>{n}</strong>
            </div>
          ))}
        </div>
      </div>
      <div className="ranked">
        {[
          [best, "Best result"],
          [worst, "Lowest result"],
        ].map(([entry, label], i) => {
          const r = entry as Activity
          return (
            <button key={i} onClick={() => pick(r)}>
              {i ? <ArrowDownRight size={16} /> : <ArrowUpRight size={16} />}
              <span>{String(label)}</span>
              <b>
                {"$"}
                {r.symbol}
              </b>
              <strong className={tone(r.pnl!)}>{amount(r.pnl!)}</strong>
            </button>
          )
        })}
      </div>
    </section>
  )
}

export function BurnStrip({ data }: { data: Snapshot }) {
  return (
    <Link href="/burns" className="burn-strip">
      <Flame size={18} />
      <span>Supply burned</span>
      <strong title={data.burns.units ?? undefined}>
        {compactSupply(data.burns.units)} $DWAM
      </strong>
      {data.burns.percent && <small>{data.burns.percent} of launch supply</small>}
      <span className="burn-link">
        Burn tracker <ChevronRight size={15} />
      </span>
    </Link>
  )
}

export function Analytics({
  data,
  rows,
  own,
  pick,
}: {
  data: Snapshot
  rows: Activity[]
  own: boolean
  pick: Pick
}) {
  const [currency, setCurrency] = useState<"SOL" | "USD">("SOL")
  const [info, setInfo] = useState(false)
  const stats = performance(rows)
  const usd = data.quote?.usd
  const convert = currency === "USD" && usd ? usd : undefined
  return (
    <>
      <div className="dash-grid">
        <section className="dash-box earnings">
          <div className="flex-pair">
            <h2>
              Realized P&amp;L{" "}
              <button
                className="hint"
                aria-label="How profit is calculated"
                aria-expanded={info}
                onClick={() => setInfo(!info)}
              >
                <Info size={16} />
              </button>
            </h2>
            <div className="money-switch" aria-label="Chart currency">
              {(["SOL", "USD"] as const).map((u) => (
                <button
                  key={u}
                  disabled={u === "USD" && !usd}
                  aria-pressed={u === (convert ? "USD" : "SOL")}
                  onClick={() => setCurrency(u)}
                >
                  {u}
                </button>
              ))}
            </div>
          </div>
          {info && (
            <div className="explainer">
              {own
                ? "Net confirmed sale proceeds less the share of the recorded dev buy budget sold. Excludes launch fees and buybacks."
                : "Estimated net proceeds from matched sales minus average cost of tokens sold. Excludes unsold tokens, unmatched trades and separate creator fees. Other payments in the same transaction can affect results."}{" "}
              Each launch is counted once by its net result for this UTC day.
              {usd
                ? " USD at " + data.quote!.source + " spot ($" + usd.toFixed(2) + "/SOL)."
                : " USD quote unavailable."}
            </div>
          )}
          <div className="earn-total">
            <b>{stats.sales ? amount(stats.total, convert) : "—"}</b>
            {stats.sales > 0 && usd && (
              <span>{amount(stats.total, convert ? undefined : usd)}</span>
            )}
          </div>
          <div className="earn-desc">
            <span>
              {stats.sales} {stats.sales === 1 ? "sale" : "sales"} · {stats.count}{" "}
              {stats.count === 1 ? "launch" : "launches"}
            </span>
            {!own && data.syncing && <span className="partial-tag">Partial history</span>}
            {!own && (
              <Link href={"/profit?day=" + data.day}>
                Breakdown <ArrowUpRight size={14} />
              </Link>
            )}
          </div>
          <Curve partial={!own && data.syncing} stats={stats} data={data} price={convert} />
        </section>
        {stats.count ? (
          <Outcomes stats={stats} pick={pick} />
        ) : (
          <section className="dash-box no-results">
            <Layers3 size={25} />
            <h2>{own ? "DWAM sales" : "Launch outcomes"}</h2>
            <p>
              {own && data.monitoring && data.dry
                ? "Dry run is monitoring BWAM. DWAM hasn’t recorded any sales for this date."
                : "Win rate and the best and lowest results appear once sales are matched."}
            </p>
            {own && (
              <Link href="/burns">
                View burn history <ChevronRight size={15} />
              </Link>
            )}
          </section>
        )}
      </div>
      {own && <BurnStrip data={data} />}
    </>
  )
}

export function DeployStats({ data, rows }: { data: Snapshot; rows: Activity[] }) {
  const confirmed = rows.filter((r) => r.status === "deployed")
  const speeds = confirmed.flatMap((r) => (r.latency === null ? [] : [r.latency]))
  const t = data.treasury
  const metrics = [
    {
      label: "Deployed",
      value: String(confirmed.length),
      caption: rows.length + " attempts",
      icon: Layers3,
    },
    {
      label: "Dev buys",
      value: amount(
        confirmed.reduce((n, r) => n + (r.spend ?? 0), 0),
        undefined,
        false,
      ),
      caption: "Recorded budgets",
      icon: ChartNoAxesCombined,
    },
    {
      label: "Avg. time to send",
      value: speeds.length
        ? Math.round(speeds.reduce((s, n) => s + n, 0) / speeds.length) + " ms"
        : "—",
      caption: "From detection",
      icon: Timer,
    },
    {
      label: "Treasury",
      value: t ? amount(Number(t.balance), undefined, false) : "—",
      caption: t
        ? clock(t.recorded_at) + " UTC · " + t.recorded_at.slice(0, 10)
        : "No snapshot",
      icon: Wallet,
    },
  ]
  return (
    <>
      <div className="dash-box deploy-kpis">
        {metrics.map(({ label, value, caption, icon: Icon }) => (
          <div key={label}>
            <span>
              <Icon size={16} />
              {label}
            </span>
            <b>{value}</b>
            <small>{caption}</small>
          </div>
        ))}
      </div>
      {t && (
        <p className="dash-foot">
          At snapshot · Dev buy budget {amount(Number(t.budget), undefined, false)} · Reserve{" "}
          {amount(Number(t.reserve), undefined, false)}
        </p>
      )}
      <BurnStrip data={data} />
    </>
  )
}
