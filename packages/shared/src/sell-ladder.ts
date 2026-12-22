import type { SellLadderStep } from "./types.js"

/**
 * Parse ladder string: "1.5:25,2:25,3:50"
 */
export function parseSellLadder(raw: string): SellLadderStep[] {
  if (!raw.trim()) return defaultSellLadder()
  const steps: SellLadderStep[] = []
  for (const part of raw.split(",")) {
    const [mult, pct] = part.split(":").map((s) => s.trim())
    if (!mult || !pct) continue
    const multiple = Number(mult)
    const sellPercent = Number(pct)
    if (!Number.isFinite(multiple) || !Number.isFinite(sellPercent)) continue
    if (multiple <= 0 || sellPercent <= 0 || sellPercent > 100) continue
    const rounded = Math.round(sellPercent * 100) / 100
    if (rounded > 0) steps.push({ multiple, sellPercent: rounded })
  }
  if (steps.length === 0) return defaultSellLadder()
  return steps
}

export function defaultSellLadder(): SellLadderStep[] {
  return [
    { multiple: 1.5, sellPercent: 25 },
    { multiple: 2, sellPercent: 25 },
    { multiple: 3, sellPercent: 50 },
  ]
}

/**
 * Returns true when current value / cost basis >= step multiple.
 */
export function shouldTriggerLadderStep({
  costBasisLamports,
  currentValueLamports,
  step,
  tranche,
}: {
  costBasisLamports: bigint
  currentValueLamports: bigint
  step: SellLadderStep
  tranche?: { amount: bigint; original: bigint }
}): boolean {
  if (costBasisLamports <= 0n) return false
  const multiple = BigInt(Math.round(step.multiple * 10_000))
  const { amount, original } = tranche ?? { amount: 1n, original: 1n }
  if (amount <= 0n || original < amount) return false
  return (
    currentValueLamports * original * 10_000n >=
    costBasisLamports * amount * multiple
  )
}

/**
 * Token amount to sell for this tranche (% of original position).
 */
export function sellAmountForStep({
  originalTokenAmount,
  remainingPercent,
  sellPercent,
}: {
  originalTokenAmount: bigint
  remainingPercent: number
  sellPercent: number
}): bigint {
  // Round cumulative sales so the last tranche includes any leftover units.
  const soldBps = 10_000 - Math.round(remainingPercent * 100)
  const nextBps = Math.min(10_000, soldBps + Math.round(sellPercent * 100))
  const sold = (bps: number) => (originalTokenAmount * BigInt(bps)) / 10_000n
  return sold(nextBps) - sold(soldBps)
}
