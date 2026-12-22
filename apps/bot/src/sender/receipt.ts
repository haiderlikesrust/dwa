import type { Connection } from "@solana/web3.js"
import { setTimeout as sleep } from "node:timers/promises"

// The signer is the fee payer at index zero. Its net change includes tips and fees.
export async function payerDelta(connection: Connection, signature: string): Promise<bigint> {
  for (let attempt = 0; attempt < 4; attempt++) {
    if (attempt) await sleep(500 * attempt)
    const tx = await connection.getTransaction(signature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 1,
    })
    if (!tx?.meta) continue
    const { preBalances, postBalances, err } = tx.meta
    const pre = preBalances[0],
      post = postBalances[0]
    if (
      err ||
      pre === undefined ||
      post === undefined ||
      !Number.isSafeInteger(pre) ||
      !Number.isSafeInteger(post)
    )
      break
    return BigInt(post) - BigInt(pre)
  }
  throw new Error("Cannot verify net SOL for " + signature)
}
