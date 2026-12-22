import {
  computeBuybackSurplusLamports,
  computeDevBuyLamports,
  lamportsFromSol,
} from "@echo/shared"
import type { Connection, PublicKey } from "@solana/web3.js"

export interface TreasuryState {
  balanceLamports: bigint
  retainerLamports: bigint
  maxDevBuyLamports: bigint
  devBuyLamports: bigint
  buybackSurplusLamports: bigint
  dailySpentLamports: bigint
}

/**
 * Tracks spend caps and available SOL for dev buys / buybacks.
 */
export function createTreasuryService({
  connection,
  treasuryWallet,
  retainerSol,
  maxDevBuySol,
  dailySpendCapSol,
}: {
  connection: Connection
  treasuryWallet: PublicKey
  retainerSol: number
  maxDevBuySol: number
  dailySpendCapSol: number
}) {
  const retainerLamports = lamportsFromSol(retainerSol)
  const maxDevBuyLamports = lamportsFromSol(maxDevBuySol)
  const dailyCapLamports = lamportsFromSol(dailySpendCapSol)
  let dailySpentLamports = 0n
  let dayKey = utcDayKey()

  function rollDay(): void {
    const key = utcDayKey()
    if (key !== dayKey) {
      dayKey = key
      dailySpentLamports = 0n
    }
  }

  async function refresh(): Promise<TreasuryState> {
    rollDay()
    const balance = BigInt(
      await connection.getBalance(treasuryWallet, "processed"),
    )
    let devBuyLamports = computeDevBuyLamports({
      treasuryBalanceLamports: balance,
      retainerLamports,
      maxDevBuyLamports,
    })
    const remainingDaily =
      dailyCapLamports > dailySpentLamports
        ? dailyCapLamports - dailySpentLamports
        : 0n
    if (devBuyLamports > remainingDaily) devBuyLamports = remainingDaily

    const buybackSurplusLamports = computeBuybackSurplusLamports({
      treasuryBalanceLamports: balance,
      retainerLamports,
      maxDevBuyLamports,
    })

    return {
      balanceLamports: balance,
      retainerLamports,
      maxDevBuyLamports,
      devBuyLamports,
      buybackSurplusLamports,
      dailySpentLamports,
    }
  }

  function recordSpend(lamports: bigint): void {
    rollDay()
    dailySpentLamports += lamports
  }

  return { refresh, recordSpend }
}

function utcDayKey(): string {
  return new Date().toISOString().slice(0, 10)
}