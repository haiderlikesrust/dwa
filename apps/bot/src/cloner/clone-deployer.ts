import {
  defaultSolQuoteMint,
  getBuyTokenAmountFromSolAmount,
  OnlinePumpSdk,
  PUMP_SDK,
  type BwamCreateEvent,
} from "@echo/shared"
import BN from "bn.js"
import type { Connection, Keypair, PublicKey } from "@solana/web3.js"
import { sendViaHeliusSender } from "../sender/helius-sender.js"
import type { TreasuryState } from "../treasury/treasury-service.js"
import { createMintPool } from "./mint-pool.js"

export interface CloneResult {
  tokenAmount: bigint
  ourMint: string
  signature: string | null
  devBuyLamports: number
  detectToSendMs: number
  dryRun: boolean
}

export function createCloneDeployer({
  connection,
  payer,
  treasuryWallet,
  onlineSdk,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  dryRun,
}: {
  connection: Connection
  payer: Keypair
  treasuryWallet: PublicKey
  onlineSdk: OnlinePumpSdk
  senderUrl: string
  heliusApiKey: string
  tipLamports: number
  priorityFeeMicroLamports: number
  dryRun: boolean
}) {
  const mintPool = createMintPool()
  let cachedGlobal: Awaited<ReturnType<OnlinePumpSdk["fetchGlobal"]>> | null =
    null
  let cachedFeeConfig: Awaited<
    ReturnType<OnlinePumpSdk["fetchFeeConfig"]>
  > | null = null

  async function warmCaches(): Promise<void> {
    const [global, feeConfig] = await Promise.all([
      onlineSdk.fetchGlobal(),
      onlineSdk.fetchFeeConfig(),
    ])
    cachedGlobal = global
    cachedFeeConfig = feeConfig
  }

  async function cloneBwamDeploy({
    event,
    treasury,
    detectedAtMs,
  }: {
    event: BwamCreateEvent
    treasury: TreasuryState
    detectedAtMs: number
  }): Promise<CloneResult> {
    if (!cachedGlobal || !cachedFeeConfig) await warmCaches()
    const global = cachedGlobal!
    const feeConfig = cachedFeeConfig!
    const devBuyLamports = Number(treasury.devBuyLamports)
    if (devBuyLamports <= 0)
      return {
        tokenAmount: 0n,
        ourMint: "",
        signature: null,
        devBuyLamports: 0,
        detectToSendMs: Date.now() - detectedAtMs,
        dryRun,
      }

    const mintKeypair = mintPool.take()
    const solAmount = new BN(devBuyLamports)
    const tokenAmount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: null,
      bondingCurve: null,
      amount: solAmount,
      quoteMint: defaultSolQuoteMint(),
    })
    // The SDK adds 1% internally. Keep the resulting buy ceiling within budget.
    const maxSolCost = solAmount.muln(100).divn(101)

    const instructions = await PUMP_SDK.createV2AndBuyInstructions({
      global,
      mint: mintKeypair.publicKey,
      name: event.name,
      symbol: event.symbol,
      uri: event.uri,
      creator: treasuryWallet,
      user: payer.publicKey,
      solAmount: maxSolCost,
      amount: tokenAmount,
      mayhemMode: event.isMayhemMode,
    })

    if (dryRun) {
      return {
        tokenAmount: BigInt(tokenAmount.toString()),
        ourMint: mintKeypair.publicKey.toBase58(),
        signature: null,
        devBuyLamports,
        detectToSendMs: Date.now() - detectedAtMs,
        dryRun: true,
      }
    }

    const detectToSendMs = Date.now() - detectedAtMs
    const signature = await sendViaHeliusSender({
      connection,
      payer,
      instructions,
      senderUrl,
      heliusApiKey,
      tipLamports,
      priorityFeeMicroLamports,
      signers: [mintKeypair],
    })

    return {
      tokenAmount: BigInt(tokenAmount.toString()),
      ourMint: mintKeypair.publicKey.toBase58(),
      signature,
      devBuyLamports,
      detectToSendMs,
      dryRun: false,
    }
  }

  return { warmCaches, cloneBwamDeploy, mintPool }
}
