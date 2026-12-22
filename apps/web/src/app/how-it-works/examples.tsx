"use client"

import { useEffect, useState } from "react"

export function Contents({ topics }: { topics: [string, string][] }) {
  const [current, setCurrent] = useState(topics[0][0])

  useEffect(() => {
    const sections = topics.map(([id]) => document.getElementById(id))
    function update() {
      const atEnd =
        window.innerHeight + window.scrollY >= document.documentElement.scrollHeight - 2
      let active = 0
      sections.forEach((section, i) => {
        if (atEnd || (section && section.getBoundingClientRect().top <= 150)) active = i
      })
      setCurrent(topics[active][0])
    }
    update()
    window.addEventListener("scroll", update, { passive: true })
    window.addEventListener("resize", update)
    return () => {
      window.removeEventListener("scroll", update)
      window.removeEventListener("resize", update)
    }
  }, [topics])

  return (
    <aside className="how-index" aria-label="On this page">
      <h2>On this page</h2>
      <ol>
        {topics.map(([id, label], i) => (
          <li key={id}>
            <a href={"#" + id} aria-current={current === id ? "location" : undefined}>
              <span>0{i + 1}</span>
              {label}
            </a>
          </li>
        ))}
      </ol>
    </aside>
  )
}

const balances = [0.4, 4.5, 12.5]
export function BudgetExample() {
  const [balance, setBalance] = useState(4.5)
  const reserve = Math.min(0.5, balance)
  const budget = Math.min(8, balance - reserve)
  const surplus = balance - reserve - budget
  const portions = [
    { label: "Reserve", value: reserve, color: "#9bafd5" },
    { label: "Dev buy", value: budget, color: "#365fdb" },
    { label: "Surplus", value: surplus, color: "#1c987e" },
  ]
  return (
    <div className="budget-example">
      <div className="budget-choice" role="group" aria-label="Choose an example SOL balance">
        <b>Example balance</b>
        <div>
          {balances.map((n) => (
            <button
              key={n}
              type="button"
              aria-pressed={balance === n}
              onClick={() => setBalance(n)}
            >
              {n} SOL
            </button>
          ))}
        </div>
      </div>
      <div className="budget-bar" aria-hidden="true">
        {portions.map((p) => (
          <span
            key={p.label}
            style={{ width: (100 * p.value) / balance + "%", background: p.color }}
          />
        ))}
      </div>
      <div aria-live="polite" aria-atomic="true">
        <dl>
          {portions.map((p) => (
            <div key={p.label}>
              <dt>
                <i style={{ background: p.color }} />
                {p.label}
              </dt>
              <dd>{p.value} SOL</dd>
            </div>
          ))}
        </dl>
        <p>
          {!budget
            ? "The balance is below the reserve. DWAM skips the launch."
            : surplus
              ? "The buy is capped at 8 SOL. The extra 4 SOL can fund a buyback if the main token is configured."
              : "After setting aside 0.5 SOL, DWAM has 4 SOL available for the initial buy."}
        </p>
      </div>
    </div>
  )
}
