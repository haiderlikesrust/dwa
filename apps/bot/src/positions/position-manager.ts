import type { SaleReceipt } from "@echo/db"
import {
  OnlinePumpSdk,
  defaultSolQuoteMint,
  PUMP_SDK,
  getSellSolAmountFromTokenAmount,
  sellAmountForStep,
  shouldTriggerLadderStep,
  type SellLadderStep,
} from "@echo/shared"
import { buildSwap, type SwapSettings } from "../sender/jupiter.js"
import { payerDelta } from "../sender/receipt.js"
import BN from "bn.js"
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token"
import { type Connection, type Keypair, PublicKey } from "@solana/web3.js"
import { sendViaHeliusSender, UnknownOutcome } from "../sender/helius-sender.js"

export interface OpenPosition {
  mint: PublicKey
  tokenAmount: bigint
  originalTokenAmount: bigint
  costBasisLamports: bigint
  paused?: boolean
  remainingPercent: number
  ladderStepIndex: number
  realizedProfitLamports: bigint
}

/**
 * Monitors open clone positions and sells in configured chip tranches.
 */
export function createPositionManager({
  connection,
  payer,
  onlineSdk,
  sellLadder,
  slippageBps,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  dryRun,
  onSellProfit,
  onSale,
  jupiterApiKey,
}: SwapSettings & {
  connection: Connection
  payer: Keypair
  onlineSdk: OnlinePumpSdk
  sellLadder: SellLadderStep[]
  slippageBps: number
  senderUrl: string
  heliusApiKey: string
  tipLamports: number
  priorityFeeMicroLamports: number
  dryRun: boolean
  onSale: (sale: SaleReceipt) => void
  onSellProfit: (lamports: bigint) => Promise<void>
}) {
  const positions = new Map<string, OpenPosition>()

  function registerPosition({
    mint,
    tokenAmount,
    costBasisLamports,
  }: {
    mint: PublicKey
    tokenAmount: bigint
    costBasisLamports: bigint
  }): void {
    positions.set(mint.toBase58(), {
      mint,
      tokenAmount,
      originalTokenAmount: tokenAmount,
      costBasisLamports,
      remainingPercent: 100,
      ladderStepIndex: 0,
      realizedProfitLamports: 0n,
    })
  }

  let evaluating = false
  async function evaluateAll(): Promise<void> {
    if (evaluating) return
    evaluating = true
    try {
      for (const pos of positions.values()) {
        if (pos.paused || pos.remainingPercent <= 0 || pos.ladderStepIndex >= sellLadder.length)
          continue
        try {
          await trySellStep(pos)
        } catch (err) {
          if (err instanceof UnknownOutcome) pos.paused = true
          console.error("[sell] failed", pos.mint.toBase58(), err)
        }
      }
    } finally {
      evaluating = false
    }
  }

  async function trySellStep(pos: OpenPosition): Promise<void> {
    const step = sellLadder[pos.ladderStepIndex]
    if (!step) return

    const global = await onlineSdk.fetchGlobal()
    const feeConfig = await onlineSdk.fetchFeeConfig()
    const sellState = await onlineSdk.fetchSellState(
      pos.mint,
      payer.publicKey,
      TOKEN_2022_PROGRAM_ID,
    )

    const sellAmount = sellAmountForStep({
      originalTokenAmount: pos.originalTokenAmount,
      remainingPercent: pos.remainingPercent,
      sellPercent: step.sellPercent,
    })
    const nextPercent = Math.max(0, pos.remainingPercent - step.sellPercent)
    if (sellAmount === 0n) {
      pos.remainingPercent = nextPercent
      pos.ladderStepIndex += 1
      return
    }
    const sellAmountBn = new BN(sellAmount.toString())

    const expectedQuote = getSellSolAmountFromTokenAmount({
      global,
      feeConfig,
      mintSupply: sellState.bondingCurve.tokenTotalSupply,
      bondingCurve: sellState.bondingCurve,
      amount: sellAmountBn,
      quoteTransferFee: sellState.quoteTransferFee,
    })
    const quoteMint = sellState.bondingCurve.quoteMint
    const native =
      quoteMint.equals(defaultSolQuoteMint()) || quoteMint.equals(PublicKey.default)
    if (expectedQuote.lten(0) || (!native && dryRun)) return
    // Never compare a token amount (e.g. USDC micros) with SOL lamports.
    // Route only what this sale is required to receive, never prior inventory.
    const swap = native
      ? null
      : await buildSwap({
          jupiterApiKey,
          slippageBps,
          direction: "sell",
          payer: payer.publicKey,
          quoteMint,
          quoteTokenProgram: sellState.quoteTokenProgram,
          amount: BigInt(expectedQuote.toString()),
        })
    const currentValue = swap?.floor ?? BigInt(expectedQuote.toString())

    if (
      !shouldTriggerLadderStep({
        costBasisLamports: pos.costBasisLamports,
        currentValueLamports: currentValue,
        tranche: { amount: sellAmount, original: pos.originalTokenAmount },
        step,
      })
    )
      return

    const instructions = await PUMP_SDK.sellV2Instructions({
      global,
      bondingCurveAccountInfo: sellState.bondingCurveAccountInfo,
      bondingCurve: sellState.bondingCurve,
      mint: pos.mint,
      user: payer.publicKey,
      amount: sellAmountBn,
      quoteAmount: expectedQuote,
      slippage: swap ? 0 : slippageBps / 100,
      tokenProgram: TOKEN_2022_PROGRAM_ID,
      quoteTokenProgram: sellState.quoteTokenProgram,
    })

    let signature: string | undefined
    if (!dryRun) {
      signature = await sendViaHeliusSender({
        connection,
        payer,
        instructions: swap
          ? [...swap.setup, ...instructions, swap.swap, swap.close]
          : instructions,
        ...(swap ? { computeUnits: 1_400_000, preflight: true } : {}),
        senderUrl,
        heliusApiKey,
        tipLamports,
        priorityFeeMicroLamports,
      })
    }

    const remainingCost = (tokens: bigint) =>
      (pos.costBasisLamports * tokens) / pos.originalTokenAmount
    const costPortion =
      remainingCost(pos.tokenAmount) - remainingCost(pos.tokenAmount - sellAmount)
    pos.remainingPercent = nextPercent
    pos.tokenAmount -= sellAmount
    pos.ladderStepIndex += 1

    // Advance the confirmed sale even if the receipt is not yet indexed.
    if (!signature) return
    const confirmedAt = new Date()
    const proceeds = await payerDelta(connection, signature)
    onSale({
      mint: pos.mint.toBase58(),
      step: pos.ladderStepIndex,
      tokens: sellAmount,
      proceeds,
      basis: costPortion,
      remaining: nextPercent,
      signature,
      confirmedAt,
    })
    const profit = proceeds > costPortion ? proceeds - costPortion : 0n
    pos.realizedProfitLamports += profit
    if (profit > 0n) await onSellProfit(profit)
  }

  return { registerPosition, evaluateAll, positions }
}
