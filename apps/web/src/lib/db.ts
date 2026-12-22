import { getPool } from "@echo/db"

/** Server-only Postgres pool (never expose DATABASE_URL to the client). */
export function getServerDb() {
  return getPool(process.env.DATABASE_URL)
}