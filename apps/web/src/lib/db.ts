import { getPool } from "@echo/db"

/** Server-only Postgres pool (never expose DATABASE_URL to the client). */
export function getServerDb() {
  return getPool(process.env.DATABASE_URL)
}
export function mainMint() {
  return process.env.MAIN_COIN_MINT || process.env.NEXT_PUBLIC_MAIN_COIN_MINT
}
