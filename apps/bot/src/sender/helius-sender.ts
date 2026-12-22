import { prepareLargeTransaction } from "./large-transaction.js"
import bs58 from "bs58"
import { HELIUS_SENDER_TIP_ACCOUNTS } from "@echo/shared"
import {
  ComputeBudgetProgram,
  PublicKey,
  SystemProgram,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type MessageV0,
  PACKET_DATA_SIZE,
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
  computeUnits?: number
  preflight?: boolean
  beforeSubmit?: (signature: string, lastValidBlockHeight: number) => Promise<void>
}

// No address tables. Count before serialization since web3.js writes into a
// fixed-size packet buffer. All length fields here are compact-u16 values.
function packetSize(m: MessageV0) {
  const length = (n: number) => (n < 128 ? 1 : n < 16384 ? 2 : 3)
  const keys = m.staticAccountKeys.length
  const signatures = m.header.numRequiredSignatures
  return (
    length(signatures) +
    64 * signatures +
    4 +
    length(keys) +
    32 * keys +
    32 +
    1 +
    length(m.compiledInstructions.length) +
    m.compiledInstructions.reduce((bytes, ix) => {
      const count = ix.accountKeyIndexes.length,
        data = ix.data.length
      return bytes + 1 + length(count) + count + length(data) + data
    }, 0)
  )
}
export async function sendViaHeliusSender({
  connection,
  payer,
  instructions,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  signers = [],
  computeUnits = 500_000,
  preflight = false,
  beforeSubmit,
}: SendViaSenderParams): Promise<string> {
  const tipIx = SystemProgram.transfer({
    fromPubkey: payer.publicKey,
    toPubkey: pickTipAccount(),
    lamports: tipLamports,
  })
  const budgetIxs = [
    ComputeBudgetProgram.setComputeUnitLimit({ units: computeUnits }),
    ComputeBudgetProgram.setComputeUnitPrice({
      microLamports: priorityFeeMicroLamports,
    }),
    tipIx,
  ]
  const allIxs = [...budgetIxs, ...instructions]
  const { blockhash, lastValidBlockHeight } = await connection.getLatestBlockhash("confirmed")
  const message = new TransactionMessage({
    payerKey: payer.publicKey,
    recentBlockhash: blockhash,
    instructions: allIxs,
  }).compileToV0Message()
  const tx = new VersionedTransaction(message)
  const extraSigners = signers.filter((s) => !s.publicKey.equals(payer.publicKey))
  // Use the configured RPC for v1, without a relay tip. Never retry a
  // broadcast via a second path when the status of the first is uncertain.
  if (packetSize(message) > PACKET_DATA_SIZE) {
    const { signature, wire } = await prepareLargeTransaction(
      connection.rpcEndpoint,
      [payer, ...extraSigners],
      instructions,
      { blockhash, lastValidBlockHeight },
      computeUnits,
      priorityFeeMicroLamports,
    )
    await beforeSubmit?.(signature, lastValidBlockHeight)
    try {
      const response = await connection.sendRawTransaction(wire, {
        preflightCommitment: "confirmed",
        maxRetries: 0,
      })
      if (response !== signature) throw new Error("Unexpected RPC response")
      const confirmation = await connection.confirmTransaction(
        { signature, blockhash, lastValidBlockHeight, abortSignal: AbortSignal.timeout(90000) },
        "confirmed",
      )
      if (confirmation.value.err)
        throw new RejectedTransaction("Transaction failed " + signature)
      return signature
    } catch (error) {
      if (error instanceof RejectedTransaction) throw error
      throw new UnknownOutcome("Verify transaction before retrying " + signature)
    }
  }
  tx.sign([payer, ...extraSigners])
  const serialized = tx.serialize()
  if (preflight) {
    const result = await connection.simulateTransaction(tx, {
      commitment: "confirmed",
      sigVerify: true,
    })
    if (result.value.err) throw new Error("Transaction simulation failed")
  }
  const encoded = Buffer.from(serialized).toString("base64")
  const url = new URL(senderUrl)
  if (heliusApiKey) url.searchParams.set("api-key", heliusApiKey)
  const body = {
    jsonrpc: "2.0",
    id: Date.now().toString(),
    method: "sendTransaction",
    params: [encoded, { encoding: "base64", skipPreflight: true, maxRetries: 0 }],
  }
  const signature = bs58.encode(tx.signatures[0]!)
  await beforeSubmit?.(signature, lastValidBlockHeight)
  try {
    const response = await fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(12000),
    })
    const json = (await response.json()) as { result?: string; error?: unknown }
    if (json.error) throw new RejectedTransaction("Sender rejected transaction")
    if (!response.ok || json.result !== signature) throw new Error("Unexpected response")
    const confirmation = await connection.confirmTransaction(
      { signature, blockhash, lastValidBlockHeight, abortSignal: AbortSignal.timeout(90000) },
      "confirmed",
    )
    if (confirmation.value.err) throw new RejectedTransaction("Transaction failed " + signature)
    return signature
  } catch (error) {
    if (error instanceof RejectedTransaction) throw error
    throw new UnknownOutcome("Verify transaction before retrying " + signature)
  }
}

class RejectedTransaction extends Error {}
export class UnknownOutcome extends Error {}
