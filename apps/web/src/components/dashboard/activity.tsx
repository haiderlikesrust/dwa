import { useEffect, useRef, useState } from "react"
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Check,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Search,
  X,
} from "lucide-react"
import type { Activity } from "@echo/db"
import { amount, clock, download, short, tone, type Snapshot, type View } from "./metrics"

function Token({ r }: { r: Activity }) {
  const k = r.mint || r.sourceMint
  const color = ["#3255b6", "#117063", "#80409f", "#a04528", "#3a6683", "#835426"][
    k.charCodeAt(1) % 6
  ]
  return (
    <span className="asset">
      <span aria-hidden="true" className="monogram" style={{ color, background: color + "15" }}>
        {Array.from(r.symbol)[0]?.toUpperCase() || "?"}
      </span>
      <span>
        <b dir="auto">
          {"$"}
          {r.symbol || "—"}
        </b>
        <small>{r.name}</small>
      </span>
    </span>
  )
}

function Result({ value, usd }: { value: number | null; usd?: number }) {
  return value === null ? (
    <span className="quiet">—</span>
  ) : (
    <span className="result">
      <strong className={tone(value)}>{amount(value)}</strong>
      {usd && <small>{amount(value, usd)}</small>}
    </span>
  )
}

function Address({ label, value, tx }: { label: string; value: string; tx?: string | null }) {
  const [copy, setCopy] = useState("Copy")
  return (
    <div className="addr">
      <span>{label}</span>
      <a href={"https://solscan.io/token/" + value} target="_blank" rel="noreferrer">
        {short(value)} <ArrowUpRight size={14} />
      </a>
      <button
        type="button"
        aria-label={copy + " " + label}
        title={copy}
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(value)
            setCopy("Copied")
            setTimeout(() => setCopy("Copy"), 1600)
          } catch {
            setCopy("Select")
          }
        }}
      >
        {copy === "Copied" ? <Check size={16} /> : <Copy size={16} />}
      </button>
      {tx && (
        <a
          className="receipt-link"
          href={"https://solscan.io/tx/" + tx}
          target="_blank"
          rel="noreferrer"
        >
          Launch <ArrowUpRight size={14} />
        </a>
      )}
      {copy === "Select" && <code>{value}</code>}
    </div>
  )
}

export function Detail({
  row: r,
  view,
  data,
  close,
}: {
  row: Activity
  view: View
  data: Snapshot
  close: () => void
}) {
  const modal = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = modal.current!
    el.showModal()
    const old = document.body.style.overflow
    document.body.style.overflow = "hidden"
    return () => {
      el.close()
      document.body.style.overflow = old
    }
  }, [])
  return (
    <dialog
      ref={modal}
      className="trade-detail"
      aria-label={"Launch details for " + r.symbol}
      onCancel={close}
      onClick={(e) => {
        if (e.target === e.currentTarget) close()
      }}
    >
      <div>
        <div className="flex-pair">
          <Token r={r} />
          <button className="square" aria-label="Close launch details" onClick={close}>
            <X size={18} />
          </button>
        </div>
        <p>
          {view === "bwam" ? "BWAM" : "DWAM"} · {r.at.slice(0, 10)} · {clock(r.at)} UTC
        </p>
        <div className="trade-total">
          <div>
            <small>Day P&amp;L · est.</small>
            <Result value={r.pnl} usd={data.quote?.usd} />
          </div>
          <div>
            <small>{view === "bwam" ? "Launch spend · est." : "Dev buy"}</small>
            <b>{r.spend === null ? "—" : amount(r.spend, undefined, false)}</b>
          </div>
          <div>
            <small>Status</small>
            <b className="case">{r.status}</b>
          </div>
        </div>
        {r.flags && (
          <>
            <p>
              {r.flags.pair === "custom" ? "Custom pair" : r.flags.pair + " pair"} ·{" "}
              {r.flags.creatorFeeBps
                ? r.flags.creatorFeeBps / 100 + "% creator fee"
                : "Standard fees"}
              {r.flags.isMayhemMode
                ? " · Mayhem excluded"
                : r.flags.cashback
                  ? " · Cashback excluded"
                  : r.flags.holderReward
                    ? " · Holder rewards"
                    : ""}
              {r.feeMirror && " · Fee split " + r.feeMirror}
            </p>
            {r.flags.pair === "custom" && (
              <Address label="Quote mint" value={r.flags.quoteMint} />
            )}
          </>
        )}
        <Address label="BWAM mint" value={r.sourceMint} tx={r.sourceTx} />
        {view !== "bwam" && r.mint && <Address label="DWAM mint" value={r.mint} tx={r.tx} />}
        {r.remaining !== null && <p>Remaining after last sale · {r.remaining}%</p>}
        <h3>Sales · {data.day} UTC</h3>
        {r.sales.length ? (
          <div className="receipts">
            <div>
              <span>Time</span>
              <span>Net received</span>
              <span>P&amp;L</span>
            </div>
            {r.sales.map((s) => (
              <a
                key={s.signature}
                href={"https://solscan.io/tx/" + s.signature}
                target="_blank"
                rel="noreferrer"
              >
                <span>
                  {clock(s.at)} <ArrowUpRight size={13} />
                </span>
                <span>{amount(s.net, undefined, false)}</span>
                <strong className={tone(s.pnl)}>{amount(s.pnl)}</strong>
              </a>
            ))}
          </div>
        ) : (
          <p>No matched sales for this date.</p>
        )}
      </div>
    </dialog>
  )
}

const titles = {
  bwam: "Launch activity",
  deploys: "Deployment history",
  profits: "Realized sales",
}
const sizes = 12
type Sort = "at" | "pnl" | "spend" | "sales" | "latency"

export function ActivityList({
  data,
  rows,
  view,
  pick,
}: {
  data: Snapshot
  rows: Activity[]
  view: View
  pick: (row: Activity) => void
}) {
  const [query, setQuery] = useState("")
  const [filter, setFilter] = useState("")
  const [sort, setSort] = useState<Sort>("at")
  const [desc, setDesc] = useState(true)
  const [page, setPage] = useState(0)
  const deploy = view === "deploys"
  const find = query.trim().toLowerCase()
  const options = deploy
    ? Array.from(new Set([...rows.map((r) => r.status), filter])).filter(Boolean)
    : [
        "Gains",
        "Losses",
        "Break-even",
        ...(view === "bwam" ? ["Partial sales", "Closed", "No result"] : []),
      ]
  const value = (r: Activity) =>
    sort === "sales" ? r.sales.length : sort === "at" ? Date.parse(r.at) : r[sort]
  const results = rows
    .filter((r) => {
      if (
        find &&
        ![
          "$" + r.symbol,
          r.name,
          r.sourceMint,
          r.mint,
          r.tx,
          r.sourceTx,
          ...r.sales.map((s) => s.signature),
        ].some((k) => k?.toLowerCase().includes(find))
      )
        return false
      if (!filter) return true
      if (deploy) return r.status === filter
      if (filter === "Partial sales") return r.status === "partial"
      if (filter === "Closed") return r.status === "closed"
      if (filter === "No result") return r.pnl === null
      if (r.pnl === null) return false
      return filter === "Gains" ? r.pnl > 0 : filter === "Losses" ? r.pnl < 0 : r.pnl === 0
    })
    .sort((a, b) => {
      const x = value(a),
        y = value(b)
      if (x === null || y === null) return Number(x === null) - Number(y === null)
      return desc ? y - x : x - y
    })
  const last = Math.max(0, Math.ceil(results.length / sizes) - 1)
  const current = Math.min(page, last)
  const header = (key: Sort, label: string, compact?: string) => (
    <th
      key={key}
      className={"col-" + key}
      aria-sort={sort === key ? (desc ? "descending" : "ascending") : "none"}
    >
      <button
        aria-label={label}
        onClick={() => {
          setSort(key)
          setDesc(sort === key ? !desc : true)
          setPage(0)
        }}
      >
        {compact ? (
          <>
            <span className="sort-full">{label}</span>
            <span className="sort-short">{compact}</span>
          </>
        ) : (
          label
        )}
        {sort === key ? desc ? <ArrowDown size={14} /> : <ArrowUp size={14} /> : null}
      </button>
    </th>
  )
  return (
    <section className="dash-box activity">
      <div className="activity-head">
        <h2>
          {titles[view]} <span>{results.length}</span>
        </h2>
        <div className="tools">
          <label>
            <Search size={16} />
            <input
              value={query}
              type="search"
              placeholder="Token or mint"
              aria-label="Search token, mint or transaction"
              onChange={(e) => {
                setQuery(e.target.value)
                setPage(0)
              }}
            />
          </label>
          <select
            aria-label="Filter results"
            value={filter}
            onChange={(e) => {
              setFilter(e.target.value)
              setPage(0)
            }}
          >
            <option value="">{deploy ? "All statuses" : "All results"}</option>
            {options.map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
          <button
            className="square"
            disabled={!results.length}
            onClick={() => download(results, view, data)}
            title="Export filtered rows as CSV"
            aria-label="Export filtered rows as CSV"
          >
            <Download size={16} />
          </button>
        </div>
      </div>
      {results.length ? (
        <>
          <table className="activity-table">
            <thead>
              <tr>
                <th>Token</th>
                {header("at", "Launch · UTC", "UTC")}
                {header("spend", view === "bwam" ? "Spend (est.)" : "Dev buy")}
                {header(deploy ? "latency" : "sales", deploy ? "Send time" : "Sales")}
                {deploy ? <th>Status</th> : header("pnl", "Day P&L (est.)", "P&L (est.)")}
                <th aria-label="Details" />
              </tr>
            </thead>
            <tbody>
              {results.slice(current * sizes, (current + 1) * sizes).map((r) => (
                <tr key={r.id} onClick={() => pick(r)}>
                  <td>
                    <button
                      className="token-pick"
                      aria-label={"Details for " + r.symbol}
                      onClick={(e) => {
                        e.stopPropagation()
                        pick(r)
                      }}
                    >
                      <Token r={r} />
                    </button>
                  </td>
                  <td className="col-at">
                    <span>{clock(r.at)}</span>
                    <small>
                      {r.at.startsWith(data.day)
                        ? short(r.mint || r.sourceMint)
                        : r.at.slice(0, 10)}
                    </small>
                  </td>
                  <td className="col-spend">
                    {r.spend === null ? "—" : amount(r.spend, undefined, false)}
                  </td>
                  <td className={deploy ? "col-latency" : "col-sales"}>
                    {deploy ? (
                      r.latency === null ? (
                        "—"
                      ) : (
                        r.latency + " ms"
                      )
                    ) : (
                      <>
                        {r.sales.length}{" "}
                        <small className="case">
                          {view === "profits" && r.remaining !== null
                            ? r.remaining + "% left"
                            : r.status}
                        </small>
                      </>
                    )}
                  </td>
                  <td className="col-pnl">
                    {deploy ? (
                      <span
                        className={
                          "case " +
                          (r.status === "deployed" ? "pos" : r.status === "failed" ? "neg" : "")
                        }
                      >
                        {r.status}
                      </span>
                    ) : r.pnl === null ? (
                      <small className="case">{r.status}</small>
                    ) : (
                      <Result value={r.pnl} usd={data.quote?.usd} />
                    )}
                  </td>
                  <td>
                    <ChevronRight size={16} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <div className="pager">
            <small>
              {current * sizes + 1}–{Math.min(results.length, (current + 1) * sizes)} of{" "}
              {results.length}
            </small>
            <button
              className="square"
              aria-label="Previous page"
              disabled={!current}
              onClick={() => setPage(current - 1)}
            >
              <ChevronLeft size={16} />
            </button>
            <span>
              {current + 1} / {last + 1}
            </span>
            <button
              className="square"
              aria-label="Next page"
              disabled={current >= last}
              onClick={() => setPage(current + 1)}
            >
              <ChevronRight size={16} />
            </button>
          </div>
        </>
      ) : (
        <div className="empty">
          <h3>
            {rows.length
              ? "No matches"
              : deploy
                ? "No DWAM deployments"
                : view === "profits"
                  ? "No recorded sales"
                  : "No launches recorded"}
          </h3>
          {rows.length ? (
            <button
              className="clear"
              onClick={() => {
                setFilter("")
                setQuery("")
                setPage(0)
              }}
            >
              Clear filters
            </button>
          ) : (
            <p>
              {deploy && data.dry && data.monitoring
                ? "Dry run is on. The detector watches BWAM without creating tokens."
                : "Try a different UTC date."}
            </p>
          )}
        </div>
      )}
    </section>
  )
}
