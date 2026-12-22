import { HELIUS_SENDER_TIP_ACCOUNTS } from "@echo/shared"
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type Keypair,
  type TransactionInstruction,
} from "@solana/web3.js"

function pickTipAccount(): PublicKey {
  const list = HELIUS_SENDER_TIP_ACCOUNTS as unknown as readonly string[]
  const pick = list[Math.floor(Math.random() * list.length)] ?? list[0]!
  return new PublicKey(pick)
}

export interface SendViaSenderParams {
  connection: Connection
  payer: Keypair
  instructions: TransactionInstruction[]
  senderUrl: string
  heliusApiKey: string
  tipLamports: number
  priorityFeeMicroLamports: number
  signers?: Keypair[]
}

/**
 * Wraps instructions with compute budget + tip, signs, fans out to Helius Sender.
 */
export async function sendViaHeliusSender({
  connection,
  payer,
  instructions,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  signers = [],
}: SendViaSenderParams): Promise<string> {
  const tipIx = SystemProgram.transfer({
    fromPubkey: payer.publicKey,
    toPubkey: pickTipAccount(),
    lamports: tipLamports,
  })
  const budgetIxs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: 500_000 }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: priorityFeeMicroLamports,
    }),
    tipIx,
  ]
  const allIxs = [...budgetIxs, ...instructions]
  const { blockhash } = await connection.getLatestBlockhash("processed")
  const message = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: blockhash,
    instructions: allIxs,
  }).compileToV0Message()
  const tx = new VersionedTransaction(message)
  const extraSigners = signers.filter(
    (s) => !s.publicKey.equals(payer.publicKey),
  )
  tx.sign([payer, ...extraSigners])
  const encoded = Buffer.from(tx.serialize()).toString("base64")
  const url = heliusApiKey
    ? `${senderUrl}?api-key=${heliusApiKey}`
    : senderUrl
  const body = {
    jsonrpc: "2.0",
    id: Date.now().toString(),
    method: "sendTransaction",
    params: [
      encoded,
      { encoding: "base64", skipPreflight: true, maxRetries: 0 },
    ],
  }
  const endpoints = [url]
  const results = await Promise.allSettled(
    endpoints.map((endpoint) =>
      fetch(endpoint, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      }).then(async (res) => {
        const json = (await res.json()) as {
          result?: string
          error?: { message: string }
        }
        if (json.error) throw new Error(json.error.message)
        if (!json.result) throw new Error("No signature in sender response")
        return json.result
      }),
    ),
  )
  const ok = results.find((r) => r.status === "fulfilled")
  if (ok && ok.status === "fulfilled") return ok.value
  const err = results.find((r) => r.status === "rejected")
  throw err && err.status === "rejected"
    ? err.reason
    : new Error("Sender submission failed")
}