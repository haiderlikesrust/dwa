import pg from "pg"
import { readdir, readFile } from "node:fs/promises"

if (!process.env.DATABASE_URL) throw new Error("DATABASE_URL is required")
const db = new pg.Client({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 10000,
})
const directory = new URL("../../db/migrations/", import.meta.url)
await db.connect()
try {
  await db.query("BEGIN")
  await db.query("SET LOCAL lock_timeout = '30s'")
  await db.query("SELECT pg_advisory_xact_lock(hashtext('dwam-schema'))")
  await db.query(
    "CREATE TABLE IF NOT EXISTS dwam_migrations (name text PRIMARY KEY, applied_at timestamptz DEFAULT now())",
  )
  for (const name of (await readdir(directory))
    .filter((n) => n.endsWith(".sql"))
    .sort()) {
    const applied = await db.query(
      "SELECT 1 FROM dwam_migrations WHERE name = $1",
      [name],
    )
    if (applied.rowCount) continue
    await db.query(await readFile(new URL(name, directory), "utf8"))
    await db.query("INSERT INTO dwam_migrations(name) VALUES ($1)", [name])
    console.info("[db] applied", name)
  }
  await db.query("COMMIT")
} finally {
  await db.end()
}
