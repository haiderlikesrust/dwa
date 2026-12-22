import {
  getPool,
  countDeploys,
  latestTreasurySnapshot,
  burnReport,
  type PgPool,
} from "@echo/db"

/** Server-only Postgres pool (never expose DATABASE_URL to the client). */
export function getServerDb() {
  return getPool(process.env.DATABASE_URL)
}
export function mainMint() {
  return process.env.MAIN_COIN_MINT || process.env.NEXT_PUBLIC_MAIN_COIN_MINT
}

export async function homeStats(pool: PgPool) {
  const [count, treasury, burns] = await Promise.all([
    countDeploys(pool),
    latestTreasurySnapshot(pool),
    burnReport(pool, mainMint(), 0),
  ])
  return {
    treasury,
    stats: {
      count,
      budget: treasury?.available_for_dev_buy_lamports ?? null,
      spent: burns.spent,
      burned: burns.units,
      percent: burns.percent,
    },
  }
}

export type HomeStats = Awaited<ReturnType<typeof homeStats>>["stats"]
