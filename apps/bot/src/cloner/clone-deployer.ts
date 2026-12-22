import {
  defaultSolQuoteMint,
  mirrorSkipReason,
  getBuyTokenAmountFromSolAmount,
  OnlinePumpSdk,
  PUMP_SDK,
  type BwamCreateEvent,
} from "@echo/shared"
import BN from "bn.js"
import { type Connection, type Keypair, PublicKey } from "@solana/web3.js"
import { sendViaHeliusSender } from "../sender/helius-sender.js"
import type { TreasuryState } from "../treasury/treasury-service.js"
import { buildSwap, type SwapSettings } from "../sender/jupiter.js"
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
  jupiterApiKey,
  slippageBps,
}: SwapSettings & {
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
  let cachedGlobal: Awaited<ReturnType<OnlinePumpSdk["fetchGlobal"]>> | null = null
  let cachedFeeConfig: Awaited<ReturnType<OnlinePumpSdk["fetchFeeConfig"]>> | null = null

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
    const excluded = mirrorSkipReason(event)
    if (excluded) throw new Error(excluded)
    const quoteMint = new PublicKey(event.quoteMint)
    const native = quoteMint.equals(defaultSolQuoteMint())
    if (dryRun && !native) throw new Error("Dry run does not request swaps")
    if (!cachedGlobal || !cachedFeeConfig || event.holderReward || !native) await warmCaches()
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
    const creatorFeeBps = new BN(event.creatorFeeBps)
    const params = {
      global,
      mint: mintKeypair.publicKey,
      name: event.name,
      symbol: event.symbol,
      uri: event.uri,
      creator: treasuryWallet,
      user: payer.publicKey,
      mayhemMode: false,
      holderReward: event.holderReward,
      creatorFeeBps,
    }
    if (event.holderReward && !global.isHolderRewardEnabled)
      throw new Error("Holder rewards are disabled")
    const quote = !native ? await onlineSdk.resolveQuoteMint(quoteMint) : null
    if (
      quote &&
      (!quote.mint.equals(quoteMint) ||
        quote.quoteTokenProgram.toBase58() !== event.quoteTokenProgram)
    )
      throw new Error("Source quote mismatch")
    const [swap, quoteTransferFee, quoteControl] = quote
      ? await Promise.all([
          buildSwap({
            jupiterApiKey,
            slippageBps,
            payer: payer.publicKey,
            direction: "buy",
            quoteMint,
            quoteTokenProgram: quote.quoteTokenProgram,
            amount: treasury.devBuyLamports,
          }),
          onlineSdk.fetchQuoteTransferFee(quoteMint),
          onlineSdk.fetchQuoteControl(),
        ])
      : [null, null, null]
    const budget = new BN((swap?.floor ?? treasury.devBuyLamports).toString())
    const tokenAmount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: null,
      bondingCurve: null,
      amount: budget,
      quoteMint,
      creatorFeeBps,
      quoteControl,
      quoteTransferFee,
      pumpQuote: quote?.pumpQuote?.curve,
    })
    if (tokenAmount.lten(0)) throw new Error("Insufficient output")
    const instructions =
      quote && swap
        ? [
            ...swap.setup,
            swap.swap,
            swap.close,
            ...(await PUMP_SDK.createV2AndBuyV2Instructions({
              ...params,
              amount: tokenAmount,
              quoteAmount: budget,
              slippage: 0,
              quoteMint,
              quoteTokenProgram: quote.quoteTokenProgram,
              pumpQuote: quote.pumpQuote?.accounts,
            })),
          ]
        : await PUMP_SDK.createV2AndBuyInstructions({
            ...params,
            amount: tokenAmount,
            solAmount: budget.muln(100).divn(101),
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
      preflight: true,
      computeUnits: swap ? 1_400_000 : 500_000,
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
