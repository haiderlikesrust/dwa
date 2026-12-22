import { LAMPORTS_PER_SOL } from "./constants.js"

export function lamportsFromSol(sol: number): bigint {
  return BigInt(Math.floor(sol * LAMPORTS_PER_SOL))
}

export function solFromLamports(lamports: bigint): number {
  return Number(lamports) / LAMPORTS_PER_SOL
}

/**
 * Dev buy size: min(maxDevBuy, balance - retainer), floored at 0.
 */
export function computeDevBuyLamports({
  treasuryBalanceLamports,
  retainerLamports,
  maxDevBuyLamports,
}: {
  treasuryBalanceLamports: bigint
  retainerLamports: bigint
  maxDevBuyLamports: bigint
}): bigint {
  const available =
    treasuryBalanceLamports > retainerLamports
      ? treasuryBalanceLamports - retainerLamports
      : 0n
  if (available <= 0n) return 0n
  return available < maxDevBuyLamports ? available : maxDevBuyLamports
}

/**
 * Surplus above retainer + max dev buy pool (for buyback/burn).
 */
export function computeBuybackSurplusLamports({
  treasuryBalanceLamports,
  retainerLamports,
  maxDevBuyLamports,
}: {
  treasuryBalanceLamports: bigint
  retainerLamports: bigint
  maxDevBuyLamports: bigint
}): bigint {
  const floor = retainerLamports + maxDevBuyLamports
  if (treasuryBalanceLamports <= floor) return 0n
  return treasuryBalanceLamports - floor
}