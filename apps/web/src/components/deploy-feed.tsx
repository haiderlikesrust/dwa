"use client"

import { LaunchResult, ProfitSummary, type LaunchProfit, type Report } from "./profit"
import { useEffect, useState } from "react"
import type { DeployRow, TreasuryRow } from "@echo/db"
import { lamportsToSol } from "@/lib/utils"
import { Icon, Stats } from "./icon"

type Feed = {
  profit: Report | null
  connected: boolean
  observer?: { updated_at: string; active: boolean } | null
  treasury: (Omit<TreasuryRow, "recorded_at"> & { recorded_at: string }) | null
  deploys: (Omit<DeployRow, "created_at" | "dev_buy_lamports"> & {
    created_at: string
    profit: LaunchProfit | null
    dev_buy_lamports: number
  })[]
}

export function DeployFeed() {
  const [data, setData] = useState<Feed>()
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(false)
  const [query, setQuery] = useState("")
  const [status, setStatus] = useState("")

  useEffect(() => {
    if (paused) return
    const controller = new AbortController()
    const { signal } = controller
    let timer: ReturnType<typeof setTimeout>
    async function load() {
      try {
        const response = await fetch("/api/deploys", {
          cache: "no-store",
          signal,
        })
        if (!response.ok) throw new Error("Feed unavailable")
        const result: Feed = await response.json()
        if (!signal.aborted) {
          setData(result)
          setFailed(false)
        }
      } catch {
        if (!signal.aborted) setFailed(true)
      } finally {
        if (!signal.aborted) timer = setTimeout(load, 3000)
      }
    }
    void load()
    return () => {
      controller.abort()
      clearTimeout(timer)
    }
  }, [paused])

  const t = data?.treasury
  const rows = data?.deploys ?? []
  const term = query.trim().toLowerCase()
  const matches = rows.filter(
    (r) =>
      (!status || r.status === status) &&
      (
        "$" +
        r.symbol +
        " " +
        r.name +
        " " +
        ((r.our_mint || "") + " " + r.bwam_mint)
      )
        .toLowerCase()
        .includes(term),
  )
  const showTrading = rows.some((row) => row.status !== "detected")
  const state = paused
    ? "Paused"
    : failed
      ? "Connection lost"
      : !data
        ? "Connecting"
        : data.connected
          ? "Live · 3s"
          : "Offline"

  return (
    <>
      {t && (
        <Stats
          items={[
            [
              "wallet",
              "Treasury balance",
              t ? lamportsToSol(t.balance_lamports) : "—",
              "SOL",
            ],
            [
              "layers",
              "Dev buy budget",
              t ? lamportsToSol(t.available_for_dev_buy_lamports) : "—",
              "SOL",
            ],
            [
              "target",
              "Retainer",
              t ? lamportsToSol(t.retainer_lamports) : "—",
              "SOL",
            ],
          ]}
        />
      )}
      {t && (
        <p className="snapshot">
          Snapshot {new Date(t.recorded_at).toLocaleString()} · Daily spend{" "}
          {lamportsToSol(t.daily_spent_lamports)} SOL
        </p>
      )}
      {data?.observer && (
        <p className="snapshot">
          <strong>BWAM detector · Dry run</strong>
          {" · "}
          {paused
            ? "Updates paused"
            : failed
              ? "Connection lost"
              : data.observer.active
                ? "Monitoring"
                : "Check overdue"}
          {" · Last scan "}
          {new Date(data.observer.updated_at).toISOString().slice(11, 19)} UTC
        </p>
      )}
      {data && <ProfitSummary report={data.profit} offline={paused || failed || !data.observer?.active} />}
      <section className="panel">
        <div className="toolbar">
          <h2>Deploy feed</h2>
          <small role="status">{state}</small>
          <button onClick={() => setPaused(!paused)}>
            {paused ? "Resume" : "Pause"}
          </button>
        </div>
        <div className="filters">
          <label>
            <Icon name="search" />
            <input
              type="search"
              aria-label="Search deploys"
              placeholder="Search token or mint"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </label>
          <select
            aria-label="Filter by status"
            value={status}
            onChange={(e) => setStatus(e.target.value)}
          >
            <option value="">All statuses</option>
            {Array.from(new Set([...rows.map((r) => r.status), status]))
              .filter(Boolean)
              .map((s) => (
                <option key={s} value={s}>
                  {s.replaceAll("_", " ")}
                </option>
              ))}
          </select>
        </div>
        {matches.length ? (
          <div className="scroll">
            <table>
              <thead>
                <tr>
                  <th>Token</th>
                  <th>BWAM P&amp;L (est.)</th>
                  <th>Status</th>
                  <th>BWAM spend (est.)</th>
                  <th>Source</th>
                  <th>Time (UTC)</th>
                  <th>Mint</th>
                  {showTrading && (
                    <>
                      <th>Dev buy</th>
                      <th>Latency</th>
                    </>
                  )}
                </tr>
              </thead>
              <tbody>
                {matches.map((r) => {
                  const mint = r.our_mint || r.bwam_mint
                  return (
                    <tr key={r.id}>
                      <td>
                        <strong>${r.symbol}</strong> {r.name}
                      </td>
                      <td>
                        <LaunchResult trade={r.profit} report={data?.profit} />
                        {r.profit?.sales.length ? (
                          <details className="pnl-sales">
                            <summary>{r.profit.open ? "Partial · " : ""}{r.profit.sales.length} sale{r.profit.sales.length === 1 ? "" : "s"}</summary>
                            {r.profit.sales.map((sig, i) => (
                              <a key={sig} href={"https://solscan.io/tx/" + sig} target="_blank" rel="noreferrer">
                                Sale {i + 1} ↗
                              </a>
                            ))}
                          </details>
                        ) : null}
                      </td>
                      <td>
                        <span className={r.status}>
                          {r.status.replaceAll("_", " ")}
                        </span>
                      </td>
                      <td>
                        {r.status === "detected"
                          ? lamportsToSol(r.dev_buy_lamports) + " SOL"
                          : "—"}
                      </td>
                      <td>
                        <a
                          href={"https://solscan.io/tx/" + r.bwam_signature}
                          target="_blank"
                          rel="noreferrer"
                        >
                          Transaction ↗
                        </a>
                      </td>
                      <td>{r.created_at.slice(0, 19).replace("T", " ")}</td>
                      <td>
                        {mint ? (
                          <a
                            href={"https://solscan.io/token/" + mint}
                            target="_blank"
                            rel="noreferrer"
                          >
                            {mint.slice(0, 5)}…{mint.slice(-4)} ↗
                          </a>
                        ) : (
                          "—"
                        )}
                      </td>
                      {showTrading && (
                        <>
                          <td>
                            {r.status === "detected"
                              ? "—"
                              : lamportsToSol(r.dev_buy_lamports) + " SOL"}
                          </td>
                          <td>
                            {r.detect_to_send_ms == null
                              ? "—"
                              : r.detect_to_send_ms + " ms"}
                          </td>
                        </>
                      )}
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">
            <Icon name="pulse" />
            <h3>
              {rows.length
                ? "No matching deploys"
                : failed || data?.connected === false
                  ? "Feed unavailable"
                  : paused
                    ? "Feed paused"
                    : data
                      ? "No deploys yet"
                      : "Connecting…"}
            </h3>
            <p>
              {rows.length
                ? "Try another search or status."
                : "The latest 40 recorded deploys will appear here."}
            </p>
          </div>
        )}
      </section>
    </>
  )
}
