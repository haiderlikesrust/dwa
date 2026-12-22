import "server-only"

type Quote = { usd: number; source: string; at: number }
let cached: Quote | null = null
let retryAt = 0
let pending: Promise<Quote | null> | undefined

async function refresh() {
  for (const [source, url] of [
    ["Coinbase", "https://api.coinbase.com/v2/prices/SOL-USD/spot"],
    ["Kraken", "https://api.kraken.com/0/public/Ticker?pair=SOLUSD"],
  ] as const) {
    try {
      const response = await fetch(url, {
        cache: "no-store", signal: AbortSignal.timeout(2200),
      })
      if (!response.ok) continue
      const json = await response.json()
      const usd = Number(source === "Coinbase" ? json.data.amount : json.result.SOLUSD.c[0])
      if (Number.isFinite(usd) && usd > 0) {
        cached = { usd, source, at: Date.now() }
        return cached
      }
    } catch {
      continue
    }
  }
  retryAt = Date.now() + 30000
  return cached && Date.now() - cached.at < 300000 ? cached : null
}

export function solPrice() {
  if (cached && Date.now() - cached.at < 60000) return cached
  if (Date.now() < retryAt) return cached && Date.now() - cached.at < 300000 ? cached : null
  pending ??= refresh().finally(() => { pending = undefined })
  return pending
}
