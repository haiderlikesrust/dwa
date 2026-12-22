import {
  PUMP_SDK,
  feeSharingConfigPda,
  rewriteFeeShareholders,
  type BwamCreateEvent,
  type FeeShareholder,
} from "@echo/shared"
import { PublicKey } from "@solana/web3.js"
import type { Connection, Keypair } from "@solana/web3.js"
import { sendViaHeliusSender } from "../sender/helius-sender.js"

/**
 * Read on-chain fee-sharing config for a mint (if any).
 */
async function fetchShareholders(
  connection: Connection,
  mint: PublicKey,
): Promise<FeeShareholder[]> {
  const pda = feeSharingConfigPda(mint)
  const info = await connection.getAccountInfo(pda, "processed")
  if (!info) return []
  const decoded = PUMP_SDK.decodeSharingConfig(info)
  if (!decoded.shareholders?.length) return []
  return decoded.shareholders.map((row) => ({
    address: row.address,
    shareBps: row.shareBps,
  }))
}

/**
 * Mirror BWAM fee shareholders onto our clone mint.
 */
export function createFeeMirror({
  connection,
  payer,
  treasuryWallet,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  dryRun,
}: {
  connection: Connection
  payer: Keypair
  treasuryWallet: PublicKey
  bwamWallet: PublicKey
  senderUrl: string
  heliusApiKey: string
  tipLamports: number
  priorityFeeMicroLamports: number
  dryRun: boolean
}) {
  async function mirrorFees({
    event,
    ourMint,
  }: {
    event: BwamCreateEvent
    ourMint: PublicKey
  }): Promise<{ mirrored: boolean; signature: string | null }> {
    const bwamMint = new PublicKey(event.mint)
    const bwamRows = await fetchShareholders(connection, bwamMint)
    if (bwamRows.length === 0) return { mirrored: false, signature: null }

    const ourExisting = await fetchShareholders(connection, ourMint)
    if (ourExisting.length > 0) return { mirrored: true, signature: null }

    const newShareholders = rewriteFeeShareholders({
      bwamShareholders: bwamRows,
      treasuryWallet,
    })

    const createConfigIx = await PUMP_SDK.createFeeSharingConfig({
      creator: treasuryWallet,
      mint: ourMint,
      pool: null,
    })

    const updateIx = await PUMP_SDK.updateFeeShares({
      authority: treasuryWallet,
      mint: ourMint,
      currentShareholders: [treasuryWallet],
      newShareholders,
      bondingCurveComplete: false,
    })

    if (dryRun) return { mirrored: true, signature: null }

    const signature = await sendViaHeliusSender({
      connection,
      payer,
      instructions: [createConfigIx, updateIx],
      senderUrl,
      heliusApiKey,
      tipLamports,
      priorityFeeMicroLamports,
    })

    return { mirrored: true, signature }
  }

  async function mirrorWhenReady({
    event,
    ourMint,
    maxAttempts = 12,
    delayMs = 2500,
  }: {
    event: BwamCreateEvent
    ourMint: PublicKey
    maxAttempts?: number
    delayMs?: number
  }): Promise<{ mirrored: boolean; signature: string | null }> {
    for (let i = 0; i < maxAttempts; i++) {
      const result = await mirrorFees({ event, ourMint })
      if (result.mirrored) return result
      await sleep(delayMs)
    }
    return { mirrored: false, signature: null }
  }

  return { mirrorFees, mirrorWhenReady, fetchShareholders: (mint: PublicKey) =>
      fetchShareholders(connection, mint) }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}