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
  bwamWallet = BWAM_WALLET,
}: {
  bwamShareholders: FeeShareholder[]
  treasuryWallet: PublicKey
  bwamWallet?: PublicKey
}): FeeShareholder[] {
  if (bwamShareholders.length === 0) return []

  const recipients = new Map<string, FeeShareholder>()
  for (const row of bwamShareholders) {
    if (!Number.isInteger(row.shareBps) || row.shareBps <= 0)
      throw new Error("Invalid fee share")
    const address = row.address.equals(bwamWallet) ? treasuryWallet : row.address
    const key = address.toBase58()
    recipients.set(key, {
      address,
      shareBps: (recipients.get(key)?.shareBps ?? 0) + row.shareBps,
    })
  }
  const rewritten = [...recipients.values()]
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
