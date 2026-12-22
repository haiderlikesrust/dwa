import {
  OnlinePumpSdk,
  PUMP_SDK,
  getSellSolAmountFromTokenAmount,
  sellAmountForStep,
  shouldTriggerLadderStep,
  type SellLadderStep,
} from "@echo/shared"
import BN from "bn.js"
import { TOKEN_2022_PROGRAM_ID } from "@solana/spl-token"
import type { Connection, Keypair, PublicKey } from "@solana/web3.js"
import { sendViaHeliusSender } from "../sender/helius-sender.js"

export interface OpenPosition {
  mint: PublicKey
  tokenAmount: bigint
  originalTokenAmount: bigint
  costBasisLamports: bigint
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
}: {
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
        if (
          pos.remainingPercent <= 0 ||
          pos.ladderStepIndex >= sellLadder.length
        )
          continue
        try {
          await trySellStep(pos)
        } catch (err) {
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

    const expectedSol = getSellSolAmountFromTokenAmount({
      global,
      feeConfig,
      mintSupply: sellState.bondingCurve.tokenTotalSupply,
      bondingCurve: sellState.bondingCurve,
      amount: sellAmountBn,
      quoteTransferFee: sellState.quoteTransferFee,
    })
    const currentValue = BigInt(expectedSol.toString())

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
      quoteAmount: expectedSol,
      slippage: slippageBps / 100,
      tokenProgram: TOKEN_2022_PROGRAM_ID,
      quoteTokenProgram: sellState.quoteTokenProgram,
    })

    if (!dryRun) {
      await sendViaHeliusSender({
        connection,
        payer,
        instructions,
        senderUrl,
        heliusApiKey,
        tipLamports,
        priorityFeeMicroLamports,
      })
    }

    const remainingCost = (tokens: bigint) =>
      (pos.costBasisLamports * tokens) / pos.originalTokenAmount
    const costPortion =
      remainingCost(pos.tokenAmount) -
      remainingCost(pos.tokenAmount - sellAmount)
    pos.remainingPercent = nextPercent
    pos.tokenAmount -= sellAmount
    pos.ladderStepIndex += 1

    const profit = currentValue > costPortion ? currentValue - costPortion : 0n
    pos.realizedProfitLamports += profit
    if (profit > 0n) await onSellProfit(profit)
  }

  return { registerPosition, evaluateAll, positions }
}
