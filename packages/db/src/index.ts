export { getPool, closePool, type PgPool } from "./pool.js"
export * from "./writes.js"
export * from "./reads.js"

import { getPool } from "./pool.js"

export function createDb(databaseUrl?: string) {
  const pool = getPool(databaseUrl)
  if (!pool) {
    console.warn("[db] DATABASE_URL not set — running without persistence")
  }
  return { pool }
}
export * from "./profit.js"

export * from "./dashboard.js"
