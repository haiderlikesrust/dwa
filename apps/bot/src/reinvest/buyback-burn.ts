import { OnlinePumpSdk, PUMP_SDK, getBuyTokenAmountFromSolAmount } from "@echo/shared"
import {
  createBurnInstruction,
  unpackMint,
  getAssociatedTokenAddressSync,
  TOKEN_2022_PROGRAM_ID,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token"
import BN from "bn.js"
import type { Connection, Keypair, PublicKey } from "@solana/web3.js"
import { sendViaHeliusSender } from "../sender/helius-sender.js"

/**
 * Spend SOL profit on main coin, then burn received tokens.
 */
export function createBuybackBurn({
  connection,
  payer,
  mainCoinMint,
  onlineSdk,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  slippageBps,
  dryRun,
  onBurn,
}: {
  connection: Connection
  payer: Keypair
  mainCoinMint: PublicKey | null
  onlineSdk: OnlinePumpSdk
  senderUrl: string
  heliusApiKey: string
  tipLamports: number
  priorityFeeMicroLamports: number
  slippageBps: number
  dryRun: boolean
  onBurn: (
    mint: string,
    tokens: string,
    signature: string,
    decimals: number,
    supply: string,
  ) => Promise<void>
}) {
  async function executeBuyback(lamports: bigint): Promise<string | null> {
    if (!mainCoinMint || lamports <= 0n) return null

    const global = await onlineSdk.fetchGlobal()
    const feeConfig = await onlineSdk.fetchFeeConfig()
    const account = await connection.getAccountInfo(mainCoinMint)
    const tokenProgram = account?.owner
    if (
      !tokenProgram ||
      !(tokenProgram.equals(TOKEN_PROGRAM_ID) || tokenProgram.equals(TOKEN_2022_PROGRAM_ID))
    ) {
      throw new Error("Invalid buyback mint")
    }
    const { decimals } = unpackMint(mainCoinMint, account, tokenProgram)
    const buyState = await onlineSdk.fetchBuyState(mainCoinMint, payer.publicKey, tokenProgram)
    const solAmount = new BN(lamports.toString())
    const tokenAmount = getBuyTokenAmountFromSolAmount({
      global,
      feeConfig,
      mintSupply: buyState.bondingCurve.tokenTotalSupply,
      bondingCurve: buyState.bondingCurve,
      amount: solAmount,
      quoteMint: buyState.quoteMint,
      quoteTransferFee: buyState.quoteTransferFee,
    })

    const buyIxs = await PUMP_SDK.buyInstructions({
      global,
      bondingCurveAccountInfo: buyState.bondingCurveAccountInfo,
      bondingCurve: buyState.bondingCurve,
      associatedUserAccountInfo: buyState.associatedUserAccountInfo,
      mint: mainCoinMint,
      user: payer.publicKey,
      solAmount,
      amount: tokenAmount,
      slippage: slippageBps / 100,
      tokenProgram,
    })

    const ata = getAssociatedTokenAddressSync(
      mainCoinMint,
      payer.publicKey,
      false,
      tokenProgram,
    )
    const burnIx = createBurnInstruction(
      ata,
      mainCoinMint,
      payer.publicKey,
      BigInt(tokenAmount.toString()),
      [],
      tokenProgram,
    )

    if (dryRun) return null

    const signature = await sendViaHeliusSender({
      connection,
      payer,
      instructions: [...buyIxs, burnIx],
      senderUrl,
      heliusApiKey,
      tipLamports,
      priorityFeeMicroLamports,
    })
    await onBurn(
      mainCoinMint.toBase58(),
      tokenAmount.toString(),
      signature,
      decimals,
      buyState.bondingCurve.tokenTotalSupply.toString(),
    )
    return signature
  }

  return { executeBuyback }
}
