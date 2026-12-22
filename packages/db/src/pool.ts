import pg from "pg"

let shared: pg.Pool | null = null

/**
 * Singleton Postgres pool (bot + Next.js server).
 */
export function getPool(databaseUrl?: string): pg.Pool | null {
  if (!databaseUrl?.trim()) return null
  if (!shared) {
    shared = new pg.Pool({
      connectionString: databaseUrl,
      max: 10,
      connectionTimeoutMillis: 3000,
    })
  }
  return shared
}

export async function closePool(): Promise<void> {
  if (shared) {
    await shared.end()
    shared = null
  }
}

export type PgPool = pg.Pool