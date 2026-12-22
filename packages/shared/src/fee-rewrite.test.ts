import { PublicKey } from "@solana/web3.js"
import { describe, expect, it } from "vitest"
import { BWAM_WALLET } from "./constants.js"
import { rewriteFeeShareholders } from "./fee-rewrite.js"

describe("rewriteFeeShareholders", () => {
  const treasury = PublicKey.unique()
  const other = PublicKey.unique()

  it("replaces BWAM wallet with treasury at same bps", () => {
    const out = rewriteFeeShareholders({
      bwamShareholders: [
        { address: BWAM_WALLET, shareBps: 7000 },
        { address: other, shareBps: 3000 },
      ],
      treasuryWallet: treasury,
    })
    expect(out[0]?.address.equals(treasury)).toBe(true)
    expect(out[0]?.shareBps).toBe(7000)
    expect(out[1]?.address.equals(other)).toBe(true)
  })

  it("throws when bps do not sum to 10000", () => {
    expect(() =>
      rewriteFeeShareholders({
        bwamShareholders: [{ address: BWAM_WALLET, shareBps: 5000 }],
        treasuryWallet: treasury,
      }),
    ).toThrow()
  })
})