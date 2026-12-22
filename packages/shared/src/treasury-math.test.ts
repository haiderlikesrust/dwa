import { describe, expect, it } from "vitest"
import {
  computeBuybackSurplusLamports,
  computeDevBuyLamports,
  lamportsFromSol,
} from "./treasury-math.js"

describe("treasury math", () => {
  it("caps dev buy at max", () => {
    const max = lamportsFromSol(8)
    const retainer = lamportsFromSol(0.5)
    const balance = lamportsFromSol(20)
    expect(
      computeDevBuyLamports({
        treasuryBalanceLamports: balance,
        retainerLamports: retainer,
        maxDevBuyLamports: max,
      }),
    ).toBe(max)
  })

  it("uses available below max", () => {
    const max = lamportsFromSol(8)
    const retainer = lamportsFromSol(0.5)
    const balance = lamportsFromSol(2)
    expect(
      computeDevBuyLamports({
        treasuryBalanceLamports: balance,
        retainerLamports: retainer,
        maxDevBuyLamports: max,
      }),
    ).toBe(lamportsFromSol(1.5))
  })

  it("computes buyback surplus", () => {
    const max = lamportsFromSol(8)
    const retainer = lamportsFromSol(0.5)
    const balance = lamportsFromSol(10)
    expect(
      computeBuybackSurplusLamports({
        treasuryBalanceLamports: balance,
        retainerLamports: retainer,
        maxDevBuyLamports: max,
      }),
    ).toBe(lamportsFromSol(1.5))
  })
})