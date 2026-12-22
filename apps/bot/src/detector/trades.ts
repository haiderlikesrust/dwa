import { PUMP_PROGRAM } from "@echo/shared"

type Balance = { mint: string; owner?: string; uiTokenAmount: { amount: string } }
export type TradeMeta = {
  preTokenBalances?: Balance[]
  postTokenBalances?: Balance[]
  logMessages?: string[] | null
  preBalances: number[]
  postBalances: number[]
  err: unknown
}

const wrapped = "So11111111111111111111111111111111111111112"

// Only recognize the instruction logged by Pump itself, including CPI calls.
function side(logs: string[]) {
  const stack: string[] = []
  const sides = new Set<string>()
  for (const line of logs) {
    const start = /^Program (\w+) invoke \[\d+\]$/.exec(line)
    if (start) stack.push(start[1]!)
    else if (/^Program \w+ (success|failed:)/.test(line)) stack.pop()
    else if (stack.at(-1) === PUMP_PROGRAM.toBase58()) {
      const trade = /^Program log: Instruction: (Buy|Sell)\w*$/.exec(line)
      if (trade) sides.add(trade[1]!)
    }
  }
  return sides.size === 1 ? [...sides][0] : undefined
}

export function readTrade(meta: TradeMeta, wallet: string, signer: number) {
  if (meta.err || signer < 0 || !meta.preTokenBalances || !meta.postTokenBalances) return
  const kind = side(meta.logMessages ?? [])
  if (!kind) return
  const balances = (list: Balance[]) => {
    const map = new Map<string, bigint>()
    for (const item of list) {
      if (item.owner !== wallet) continue
      map.set(item.mint, (map.get(item.mint) ?? 0n) + BigInt(item.uiTokenAmount.amount))
    }
    return map
  }
  const pre = balances(meta.preTokenBalances)
  const post = balances(meta.postTokenBalances)
  const changed = [...new Set([...pre.keys(), ...post.keys()])].filter(
    mint => mint !== wrapped && (pre.get(mint) ?? 0n) !== (post.get(mint) ?? 0n),
  )
  const mint = changed[0]
  if (!mint || changed.length !== 1) return
  const before = pre.get(mint) ?? 0n
  const after = post.get(mint) ?? 0n
  const a = meta.preBalances[signer], b = meta.postBalances[signer]
  if (a == null || b == null || !Number.isSafeInteger(a) || !Number.isSafeInteger(b)) return
  const net = BigInt(b) - BigInt(a) + (post.get(wrapped) ?? 0n) - (pre.get(wrapped) ?? 0n)
  if (kind === "Buy" ? after <= before || net >= 0n : before <= after || net <= 0n) return
  return { mint, before, after, net }
}
