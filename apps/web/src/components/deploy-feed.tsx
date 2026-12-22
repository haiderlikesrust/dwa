"use client"

import { useEffect, useState } from "react"
import {
  CalendarDays,
  ChevronLeft,
  ChevronRight,
  Pause,
  Play,
  Radio,
  Layers3,
  ChartNoAxesCombined,
} from "lucide-react"
import type { Activity } from "@echo/db"
import { ActivityList, Detail } from "./dashboard/activity"
import { Analytics, BurnStrip, DeployStats } from "./dashboard/analytics"
import { clock, isoDay, type Snapshot, type View } from "./dashboard/metrics"

const sections = [
  ["bwam", "BWAM activity", Radio],
  ["deploys", "DWAM deploys", Layers3],
  ["profits", "DWAM profits", ChartNoAxesCombined],
] as const

function adjacent(day: string, delta: number) {
  return new Date(Date.parse(day) + 86400000 * delta).toISOString().slice(0, 10)
}

export function DeployFeed() {
  const [view, setView] = useState<View>("bwam")
  const [day, setDay] = useState("")
  const [snapshot, setSnapshot] = useState<Snapshot>()
  const [failed, setFailed] = useState(false)
  const [paused, setPaused] = useState(false)
  const [selected, setSelected] = useState<Activity | null>(null)
  const [retry, setRetry] = useState(0)
  const today = isoDay()
  const date = day || snapshot?.day || today

  useEffect(() => {
    if (paused) return
    let stopped = false
    let timer: ReturnType<typeof setTimeout>
    let request: AbortController
    async function load() {
      request = new AbortController()
      const timeout = setTimeout(() => request.abort(), 12000)
      try {
        const response = await fetch("/api/dashboard" + (day ? "?day=" + day : ""), {
          cache: "no-store",
          signal: request.signal,
        })
        if (!response.ok) throw new Error()
        const data: Snapshot = await response.json()
        if (!stopped) {
          setSnapshot(data)
          setFailed(false)
        }
      } catch {
        if (!stopped) setFailed(true)
      } finally {
        clearTimeout(timeout)
        if (!stopped) timer = setTimeout(load, day ? 60000 : 5000)
      }
    }
    void load()
    return () => {
      stopped = true
      request.abort()
      clearTimeout(timer)
    }
  }, [day, paused, retry])

  function changeDay(value: string) {
    if (!value || value > today || value < "2020-01-01" || value === date) return
    setPaused(false)
    setFailed(false)
    setSelected(null)
    setSnapshot(undefined)
    setDay(value === today ? "" : value)
  }
  const status = paused
    ? "Paused"
    : failed
      ? "Connection lost"
      : !snapshot
        ? "Connecting"
        : !snapshot.monitoring
          ? "Check overdue"
          : snapshot.dry
            ? "Monitoring · Dry run"
            : "Trading worker online"
  const rows = snapshot
    ? view === "bwam"
      ? snapshot.bwam
      : snapshot.dwam.filter((row) =>
          view === "profits" ? row.sales.length > 0 : row.at.startsWith(date),
        )
    : []
  const healthy = !paused && !failed && snapshot?.monitoring

  return (
    <div className="dashboard">
      <div className="dash-title">
        <div>
          <h1>Dashboard</h1>
          <span
            role="status"
            className={"feed-state " + (healthy ? "healthy" : "")}
            title={
              snapshot?.updated
                ? "Last worker signal " + clock(snapshot.updated) + " UTC"
                : undefined
            }
          >
            <i />
            {status}
          </span>
        </div>
        <div className="dash-control">
          {snapshot?.updated && <small>Last signal {clock(snapshot.updated)} UTC</small>}
          <button
            className="square"
            disabled={!snapshot}
            title={paused ? "Resume updates" : "Pause updates"}
            aria-label={paused ? "Resume updates" : "Pause updates"}
            onClick={() => setPaused(!paused)}
          >
            {paused ? <Play size={15} /> : <Pause size={15} />}
          </button>
        </div>
      </div>
      <div className="tab-line">
        <div className="dash-tabs" aria-label="Dashboard sections" role="group">
          {sections.map(([key, label, Icon]) => (
            <button
              key={key}
              aria-pressed={key === view}
              onClick={() => {
                setView(key)
                setSelected(null)
              }}
            >
              <Icon size={17} />
              {label}
            </button>
          ))}
        </div>
        <div className="date-switch">
          <button
            aria-label="Previous day"
            disabled={date <= "2020-01-01"}
            onClick={() => changeDay(adjacent(date, -1))}
          >
            <ChevronLeft size={17} />
          </button>
          <label>
            <CalendarDays size={15} />
            <span suppressHydrationWarning>{day || "Today"} · UTC</span>
            <input
              type="date"
              value={date}
              min="2020-01-01"
              max={today}
              aria-label="Select UTC date"
              onClick={(e) => {
                try {
                  e.currentTarget.showPicker?.()
                } catch {
                  /* native date input */
                }
              }}
              onChange={(e) => changeDay(e.target.value)}
            />
          </label>
          <button
            aria-label="Next day"
            disabled={date >= today}
            onClick={() => changeDay(adjacent(date, 1))}
          >
            <ChevronRight size={17} />
          </button>
        </div>
      </div>
      {failed && (
        <p role="alert" className="dash-error">
          {snapshot ? "Showing the last available snapshot." : "Dashboard data is unavailable."}
          <button
            onClick={() => {
              setPaused(false)
              setRetry((i) => i + 1)
            }}
          >
            Retry
          </button>
        </p>
      )}
      {snapshot ? (
        <>
          {view === "deploys" ? (
            <DeployStats rows={rows} data={snapshot} />
          ) : (
            <Analytics
              key={view + date}
              data={snapshot}
              rows={rows}
              own={view === "profits"}
              pick={setSelected}
            />
          )}
          <ActivityList
            key={view + date}
            data={snapshot}
            view={view}
            rows={rows}
            pick={setSelected}
          />
          {view === "bwam" && <BurnStrip data={snapshot} />}
          <div className="dash-foot">
            <span>
              Snapshot {clock(snapshot.asOf)} UTC ·{" "}
              {paused ? "Updates paused" : day ? "Updates every minute" : "Updates every 5s"}
            </span>
            {snapshot.quote && (
              <span>
                1 SOL ≈ ${snapshot.quote.usd.toFixed(2)} · {snapshot.quote.source}
              </span>
            )}
          </div>
          {selected && (
            <Detail
              view={view}
              data={snapshot}
              row={rows.find((r) => r.id === selected.id) ?? selected}
              close={() => setSelected(null)}
            />
          )}
        </>
      ) : (
        !failed && (
          <div className="dash-loading" role="status">
            Loading activity…
          </div>
        )
      )}
    </div>
  )
}
