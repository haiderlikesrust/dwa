"use client"

import { useEffect, useState } from "react"
import type { DeployRow, TreasuryRow } from "@echo/db"
import { lamportsToSol } from "@/lib/utils"
import { Icon, Stats } from "./icon"

type Feed = {
  connected: boolean
  treasury: (Omit<TreasuryRow, "recorded_at"> & { recorded_at: string }) | null
  deploys: (Omit<DeployRow, "created_at" | "dev_buy_lamports"> & {
    created_at: string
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
      ("$" + r.symbol + " " + r.name + " " + (r.our_mint || ""))
        .toLowerCase()
        .includes(term),
  )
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
                  <th>Status</th>
                  <th>Dev buy</th>
                  <th>Latency</th>
                  <th>Time (UTC)</th>
                  <th>Mint</th>
                </tr>
              </thead>
              <tbody>
                {matches.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <strong>${r.symbol}</strong> {r.name}
                    </td>
                    <td>
                      <span className={r.status}>
                        {r.status.replaceAll("_", " ")}
                      </span>
                    </td>
                    <td>{lamportsToSol(r.dev_buy_lamports)} SOL</td>
                    <td>
                      {r.detect_to_send_ms == null
                        ? "—"
                        : r.detect_to_send_ms + " ms"}
                    </td>
                    <td>{r.created_at.slice(0, 19).replace("T", " ")}</td>
                    <td>
                      {r.our_mint ? (
                        <a
                          href={"https://solscan.io/token/" + r.our_mint}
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
