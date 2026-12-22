import { PublicKey } from "@solana/web3.js"
import { BWAM_WALLET } from "./constants.js"
import type { FeeShareholder } from "./types.js"

const BPS_TOTAL = 10_000

/**
 * Mirror BWAM fee shareholders: replace only his wallet with our treasury.
 */
export function rewriteFeeShareholders({
  bwamShareholders,
  treasuryWallet,
}: {
  bwamShareholders: FeeShareholder[]
  treasuryWallet: PublicKey
}): FeeShareholder[] {
  if (bwamShareholders.length === 0) return []

  const rewritten = bwamShareholders.map((row) => {
    const isBwam = row.address.equals(BWAM_WALLET)
    return {
      address: isBwam ? treasuryWallet : row.address,
      shareBps: row.shareBps,
    }
  })

  assertBpsSum(rewritten)
  return rewritten
}

function assertBpsSum(rows: FeeShareholder[]): void {
  const sum = rows.reduce((acc, r) => acc + r.shareBps, 0)
  if (sum !== BPS_TOTAL)
    throw new Error(`Fee shareholders must sum to ${BPS_TOTAL} bps, got ${sum}`)
}

/**
 * Whether treasury appears as a recipient after rewrite (for logging).
 */
export function treasuryShareBps({
  shareholders,
  treasuryWallet,
}: {
  shareholders: FeeShareholder[]
  treasuryWallet: PublicKey
}): number {
  return shareholders
    .filter((s) => s.address.equals(treasuryWallet))
    .reduce((acc, s) => acc + s.shareBps, 0)
}