import { describe, expect, it } from "vitest"
import {
  parseSellLadder,
  sellAmountForStep,
  shouldTriggerLadderStep,
} from "./sell-ladder.js"

describe("sell ladder", () => {
  it("parses config string", () => {
    const steps = parseSellLadder("1.5:25,2:50")
    expect(steps).toHaveLength(2)
    expect(steps[0]?.multiple).toBe(1.5)
  })

  it("compares a partial sale with its own share of the cost", () => {
    const triggered = (currentValueLamports: bigint) =>
      shouldTriggerLadderStep({
        costBasisLamports: 1000n,
        currentValueLamports,
        step: { multiple: 1.5, sellPercent: 25 },
        tranche: { amount: 25n, original: 100n },
      })
    expect(triggered(374n)).toBe(false)
    expect(triggered(375n)).toBe(true)
  })

  it("triggers at threshold", () => {
    expect(
      shouldTriggerLadderStep({
        costBasisLamports: 1_000_000_000n,
        currentValueLamports: 1_600_000_000n,
        step: { multiple: 1.5, sellPercent: 25 },
      }),
    ).toBe(true)
  })
  it("does not round a fractional threshold down", () => {
    expect(
      shouldTriggerLadderStep({
        costBasisLamports: 3n,
        currentValueLamports: 4n,
        step: { multiple: 1.5, sellPercent: 25 },
      }),
    ).toBe(false)
  })

  it("allocates every unit and caps the final sale", () => {
    const amount = (remainingPercent: number, sellPercent: number) =>
      sellAmountForStep({
        originalTokenAmount: 7n,
        remainingPercent,
        sellPercent,
      })
    expect([amount(100, 25), amount(75, 25), amount(50, 75)]).toEqual([
      1n,
      2n,
      4n,
    ])
  })
})
