import type { PgPool } from "@echo/db"

type State = "pending" | "review" | "verified"
type Pending = { mint: string; source_mint: string }
export type Job = Pending & {
  attempts: number
  signature: string | null
  valid_until: string | null
}
type Save = (signature: string, until: number) => Promise<void>
type Inspect = (job: Job, save: Save) => Promise<State>

export function checkDelay(attempt: number) {
  // Common case: fees configured just after launch. Older mints never expire.
  return attempt <= 12
    ? 2500
    : Math.min(900_000, 5000 * 2 ** Math.min(8, Math.floor((attempt - 13) / 4)))
}

export function createFeeQueue(
  pool: PgPool | null,
  treasury: string,
  wallet: string,
  inspect: Inspect,
) {
  let stopped = false,
    busy = false
  let timer: ReturnType<typeof setTimeout> | undefined
  // Pending inserts stay in memory during an outage. Local runs without
  // Postgres use the same checks, but cannot resume after process exit.
  const waiting = new Map<string, Job & { due: number }>()

  async function persist(mint: string, sourceMint: string) {
    if (!pool) return
    await pool.query(
      "INSERT INTO fee_mirrors(mint,source_mint,treasury,source_wallet) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
      [mint, sourceMint, treasury, wallet],
    )
    waiting.delete(mint)
  }

  async function take() {
    if (!pool) {
      const next = [...waiting.values()].find((j) => j.due <= Date.now())
      if (next) {
        next.attempts++
        next.due = Date.now() + 180000
      }
      return next
    }
    for (const [mint, job] of waiting) await persist(mint, job.source_mint)
    const result = await pool.query<Job>(
      `WITH candidate AS (SELECT mint FROM fee_mirrors
        WHERE treasury=$1 AND source_wallet=$2 AND state='pending' AND next_check<=now()
        ORDER BY next_check LIMIT 1 FOR UPDATE SKIP LOCKED)
       UPDATE fee_mirrors f SET attempts=attempts+1, next_check=now()+interval '3 minutes',updated_at=now()
       FROM candidate c WHERE f.mint=c.mint
       RETURNING f.mint,f.source_mint,f.attempts,f.signature,f.valid_until`,
      [treasury, wallet],
    )
    return result.rows[0]
  }

  async function poll() {
    if (stopped || busy) return
    busy = true
    let delay = 1500
    try {
      const job = await take()
      if (!job || stopped) return
      delay = 200
      const save: Save = async (signature, until) => {
        if (stopped) throw new Error("Queue stopped")
        // Persist before broadcast. Even after a crash no second transaction
        // can be sent while the first blockhash might still be valid.
        if (pool) {
          const res = await pool.query(
            `UPDATE fee_mirrors SET signature=$3,valid_until=$4,updated_at=now()
            WHERE mint=$1 AND attempts=$2 AND state='pending' AND next_check>now() RETURNING mint`,
            [job.mint, job.attempts, signature, until],
          )
          if (!res.rows.length) throw new Error("Lost fee job lease")
        }
        job.signature = signature
        job.valid_until = String(until)
      }
      let state: State = "pending"
      try {
        state = await inspect(job, save)
      } catch {
        console.warn("[fees] rechecking", job.mint, "attempt", job.attempts)
      }
      const wait = job.signature ? 15000 : checkDelay(job.attempts)
      if (pool) {
        await pool.query(
          `UPDATE fee_mirrors SET state=$3,updated_at=now(),next_check=now()+$4::int*interval '1 millisecond'
           WHERE mint=$1 AND attempts=$2 AND state='pending'`,
          [job.mint, job.attempts, state, wait],
        )
      } else if (state !== "pending") waiting.delete(job.mint)
      else waiting.get(job.mint)!.due = Date.now() + wait
      if (state !== "pending") console.info("[fees]", state, job.mint)
    } catch {
      console.warn("[fees] job storage unavailable, retrying")
      delay = 5000
    } finally {
      busy = false
      if (!stopped) timer = setTimeout(() => void poll(), delay)
    }
  }

  return {
    start() {
      if (!timer && !busy) void poll()
    },
    async enqueue(mint: string, source_mint: string) {
      if (stopped || waiting.has(mint)) return
      waiting.set(mint, {
        mint,
        source_mint,
        attempts: 0,
        signature: null,
        valid_until: null,
        due: 0,
      })
      try {
        await persist(mint, source_mint)
      } catch {
        console.warn("[fees] will retry saving", mint)
      }
      if (!busy) {
        clearTimeout(timer)
        void poll()
      }
    },
    stop() {
      stopped = true
      clearTimeout(timer)
    },
  }
}
