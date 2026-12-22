import { getServerDb } from "@/lib/db"

export const dynamic = "force-dynamic"

export async function GET() {
  try {
    const pool = getServerDb()
    if (pool) {
      await pool.query("SELECT 1 FROM deploys, treasury_snapshots, burns LIMIT 0")
      return Response.json({ ok: true, database: "postgres" })
    }
  } catch {
    // Keep connection information and SQL errors out of public responses.
  }
  return Response.json({ ok: false }, { status: 503 })
}
