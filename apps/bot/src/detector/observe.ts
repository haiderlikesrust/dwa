import { readTrade, type TradeMeta } from "./trades.js"
import { createDb, launchFlags } from "@echo/db"
import { BWAM_WALLET, PUMP_PROGRAM, parseBwamCreateFromTx } from "@echo/shared"
import { PublicKey } from "@solana/web3.js"
import bs58 from "bs58"
import { setTimeout as sleep } from "node:timers/promises"

// Deliberately independent of the signing, treasury and transaction sender modules.
if (
  process.env.DRY_RUN !== "true" ||
  !["false", "0"].includes(process.env.KILL_SWITCH ?? "false")
) {
  throw new Error("Observer requires DRY_RUN=true and the kill switch off")
}
const database = createDb(process.env.DATABASE_URL)
if (!database.pool) throw new Error("DATABASE_URL required")
const pool = database.pool
const wallet = process.env.BWAM_WALLET ? new PublicKey(process.env.BWAM_WALLET) : BWAM_WALLET
const endpoint = process.env.SOLANA_RPC_URL || "https://api.mainnet-beta.solana.com"
const key = "observer:" + wallet.toBase58()
const commitment = "confirmed"
type Signature = { blockTime?: number | null; signature: string; err: unknown }
type Instruction = { programIdIndex: number; accounts: number[]; data: string }
type Transaction = {
  slot: number
  blockTime: number | null
  transaction: {
    message: {
      accountKeys: string[]
      header: { numRequiredSignatures: number }
      instructions: Instruction[]
    }
  }
  meta:
    | (TradeMeta & {
        err: unknown
        fee: number
        preBalances: number[]
        postBalances: number[]
        loadedAddresses?: { writable: string[]; readonly: string[] }
        innerInstructions?: { instructions: Instruction[] }[] | null
      })
    | null
}
async function rpc<T>(
  method: "getSignaturesForAddress" | "getTransaction",
  params: unknown[],
): Promise<T> {
  const response = await fetch(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
    signal: AbortSignal.timeout(12000),
  })
  if (!response.ok) throw new Error(method + " HTTP " + response.status)
  const json = (await response.json()) as {
    result: T
    error?: { code: number }
  }
  if (json.error || !("result" in json)) throw new Error(method + " RPC " + json.error?.code)
  return json.result
}

function parse(signature: string, tx: Transaction) {
  const { meta, slot } = tx
  if (!meta || meta.err) return null
  const msg = tx.transaction.message
  const signer = msg.accountKeys.indexOf(wallet.toBase58())
  if (signer < 0 || signer >= msg.header.numRequiredSignatures) return null
  const loaded = meta.loadedAddresses
  const keys = [...msg.accountKeys, ...(loaded?.writable ?? []), ...(loaded?.readonly ?? [])]
  const instructions = [
    ...msg.instructions,
    ...(meta.innerInstructions ?? []).flatMap((group) => group.instructions),
  ]
    .filter(
      (ix) => keys[ix.programIdIndex] === PUMP_PROGRAM.toBase58() && ix.accounts[5] === signer,
    )
    .map((ix) => ({ ...ix, data: bs58.decode(ix.data) }))
  if (!instructions.length) return null
  return parseBwamCreateFromTx({
    signature,
    slot,
    meta,
    pumpProgramId: PUMP_PROGRAM,
    bwamWallet: wallet,
    transaction: {
      message: { accountKeys: keys.map((k) => bs58.decode(k)), instructions },
    },
  })
}

async function recent(cursor?: string) {
  const records: Signature[] = []
  let before: string | undefined
  const limit = cursor ? 1000 : 12
  for (;;) {
    const page = await rpc<Signature[]>("getSignaturesForAddress", [
      wallet.toBase58(),
      { commitment, limit, until: cursor, before },
    ])
    records.push(...page)
    if (!cursor || page.length < limit) break
    before = page.at(-1)?.signature
  }
  return records.reverse()
}

async function record(signature: string, tx: Transaction) {
  const db = pool
  const event = parse(signature, tx)
  if (event) {
    const result = await db.query(
      `INSERT INTO deploys(bwam_signature,bwam_mint,name,symbol,uri,dev_buy_lamports,status,created_at,launch_flags)
       SELECT $1,$2,$3,$4,$5,$6,'detected',coalesce(to_timestamp($7),now()),$8
       WHERE NOT EXISTS (SELECT 1 FROM deploys WHERE bwam_signature=$1 AND status='detected')`,
      [
        signature,
        event.mint,
        event.name,
        event.symbol,
        event.uri,
        event.devBuyLamports,
        tx.blockTime,
        launchFlags(event),
      ],
    )
    if (result.rowCount) console.info("[observer] detected", event.mint, "slot", event.slot)
  }
  const msg = tx.transaction.message
  const address = wallet.toBase58()
  const signer = msg.accountKeys.indexOf(address)
  if (!tx.meta || !tx.blockTime || signer < 0 || signer >= msg.header.numRequiredSignatures)
    return
  const trade = readTrade(tx.meta, address, signer)
  if (!trade) return
  await pool.query(
    "INSERT INTO bwam_trades(wallet,signature,mint,slot,chain_time,before_tokens,after_tokens,net_lamports) " +
      "VALUES ($1,$2,$3,$4,to_timestamp($5),$6,$7,$8) ON CONFLICT DO NOTHING",
    [
      address,
      signature,
      trade.mint,
      tx.slot,
      tx.blockTime,
      trade.before.toString(),
      trade.after.toString(),
      trade.net.toString(),
    ],
  )
}

async function run() {
  const db = await pool.connect()
  db.on("error", () => {
    console.error("[observer] database disconnected")
    process.exit(1)
  })
  const lock = await db.query("SELECT pg_try_advisory_lock(hashtext($1)) AS acquired", [key])
  if (!lock.rows[0].acquired) throw new Error("Another observer is running")
  const saved = await db.query("SELECT value->>'cursor' AS cursor FROM settings WHERE key=$1", [
    key,
  ])
  let cursor: string | undefined = saved.rows[0]?.cursor
  let stopping = false
  process.once("SIGTERM", () => {
    stopping = true
  })
  process.once("SIGINT", () => {
    stopping = true
  })
  let failures = 0
  let initial = true
  console.info("[observer] DRY_RUN=true · detection only ·", wallet.toBase58())
  async function checkpoint() {
    await db.query(
      "INSERT INTO settings(key,value,updated_at) VALUES ($1,$2,now()) " +
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
      [key, JSON.stringify({ cursor })],
    )
  }

  // Walk backward from the last pre-upgrade signature during idle time.
  // The forward detector always gets priority and has its own cursor.
  const historyKey = "history:" + wallet.toBase58()
  const history = (await db.query("SELECT value FROM settings WHERE key=$1", [historyKey]))
    .rows[0]?.value
  let before: string | undefined = history?.before
  let done = history?.done ?? false
  const cutoff = history?.cutoff ?? Math.floor(Date.now() / 86400000) * 86400 - 3600
  let queue: Signature[] = []
  let retryAt = 0
  async function backfill() {
    if (!queue.length) {
      queue = await rpc<Signature[]>("getSignaturesForAddress", [
        wallet.toBase58(),
        { commitment, before, limit: 500 },
      ])
      if (!queue.length) done = true
    }
    for (let i = 0; i < 4 && queue.length && !stopping; i++) {
      const item = queue[0]!
      if (item.blockTime && item.blockTime < cutoff) {
        done = true
        break
      }
      if (!item.err) {
        const tx = await rpc<Transaction | null>("getTransaction", [
          item.signature,
          { commitment, encoding: "json", maxSupportedTransactionVersion: 1 },
        ])
        if (!tx) throw new Error("Missing historical transaction")
        await record(item.signature, tx)
        await sleep(1150)
      }
      before = item.signature
      queue.shift()
    }
    await db.query(
      "INSERT INTO settings(key,value,updated_at) VALUES ($1,$2,now()) " +
        "ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
      [historyKey, JSON.stringify({ before, cutoff, done })],
    )
  }
  // Enrich recent pre-upgrade detections during idle polls. Only fill the
  // missing flags on an exact signature/mint match, never replay a deployment.
  let missing: { bwam_signature: string; bwam_mint: string }[] | undefined
  async function enrichRecent() {
    missing ??= (
      await db.query<{ bwam_signature: string; bwam_mint: string }>(
        "SELECT bwam_signature,bwam_mint FROM deploys WHERE status='detected' " +
          "AND launch_flags IS NULL AND created_at >= now()-interval '24 hours' " +
          "ORDER BY created_at DESC LIMIT 250",
      )
    ).rows
    const row = missing[0]
    if (!row) return
    const tx = await rpc<Transaction | null>("getTransaction", [
      row.bwam_signature,
      { commitment, encoding: "json", maxSupportedTransactionVersion: 1 },
    ])
    const event = tx && parse(row.bwam_signature, tx)
    if (event && event.mint === row.bwam_mint)
      await db.query(
        "UPDATE deploys SET launch_flags=$1 WHERE bwam_signature=$2 AND bwam_mint=$3 " +
          "AND status='detected' AND launch_flags IS NULL",
        [launchFlags(event), row.bwam_signature, row.bwam_mint],
      )
    missing.shift()
  }
  while (!stopping) {
    try {
      const batch = await recent(cursor)
      for (const { signature, err } of batch) {
        if (stopping) break
        if (!err) {
          const tx = await rpc<Transaction | null>("getTransaction", [
            signature,
            { commitment, encoding: "json", maxSupportedTransactionVersion: 1 },
          ])
          if (!tx) throw new Error("Transaction not indexed yet")
          await record(signature, tx)
          await sleep(1100)
        }
        cursor = signature
        if (batch.length > 1) await checkpoint()
      }
      await checkpoint()
      if (failures || initial)
        console.info("[observer] caught up", batch.length, "transactions checked")
      initial = false
      failures = 0
      const started = Date.now()
      if (!stopping && started >= retryAt) {
        try {
          if (!done) await backfill()
          else if (!batch.length) await enrichRecent()
        } catch {
          retryAt = Date.now() + 30000
          console.warn("[observer] history paused, retrying in 30s")
        }
      }
      await sleep(Math.max(0, 5000 - (Date.now() - started)))
    } catch (error) {
      failures++
      console.error(
        "[observer] retry",
        failures,
        error instanceof Error ? error.message : "request error",
      )
      await sleep(Math.min(60000, 5000 * 2 ** Math.min(failures, 4)))
    }
  }
  db.release(true)
  await pool.end()
}

run().catch(() => {
  console.error("[observer] startup failed")
  process.exit(1)
})
