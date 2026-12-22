import {
  PUMP_SDK,
  PUMP_FEE_PROGRAM_ID,
  PUMP_PROGRAM,
  bondingCurvePda,
  canonicalPumpPoolPdaWithQuote,
  feeSharingConfigPda,
  getPumpAmmProgram,
  mirrorSkipReason,
  rewriteFeeShareholders,
  type BwamCreateEvent,
  type FeeShareholder,
} from "@echo/shared"
import type { PgPool } from "@echo/db"
import { NATIVE_MINT, TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID } from "@solana/spl-token"
import { PublicKey, type AccountInfo, type Connection, type Keypair } from "@solana/web3.js"
import { sendViaHeliusSender } from "../sender/helius-sender.js"
import { createFeeQueue, type Job } from "./fee-queue.js"

function decode(info: AccountInfo<Buffer> | null, mint: PublicKey) {
  if (!info) return null
  if (!info.owner.equals(PUMP_FEE_PROGRAM_ID)) throw new Error("Unexpected fee config owner")
  const config = PUMP_SDK.decodeSharingConfig(info)
  if (!config.mint.equals(mint)) throw new Error("Unexpected fee config mint")
  return config
}

export function sharesEqual(a: FeeShareholder[], b: FeeShareholder[]) {
  return (
    a.length === b.length &&
    b.every((row) =>
      a.some((s) => s.address.equals(row.address) && s.shareBps === row.shareBps),
    )
  )
}

export function createFeeMirror({
  pool,
  connection,
  payer,
  treasuryWallet,
  bwamWallet,
  senderUrl,
  heliusApiKey,
  tipLamports,
  priorityFeeMicroLamports,
  dryRun,
}: {
  pool: PgPool | null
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
  async function inspect(
    job: Job,
    save: (signature: string, height: number) => Promise<void>,
  ): Promise<"verified" | "pending" | "review"> {
    if (dryRun) return "pending"
    const source = new PublicKey(job.source_mint)
    const mint = new PublicKey(job.mint)
    const dest = feeSharingConfigPda(mint)
    const [srcInfo, destInfo, curveInfo] = await connection.getMultipleAccountsInfo(
      [feeSharingConfigPda(source), dest, bondingCurvePda(mint)],
      "confirmed",
    )
    const original = decode(srcInfo ?? null, source)
    if (!original?.shareholders.length || !curveInfo) return "pending"
    if (!curveInfo.owner.equals(PUMP_PROGRAM)) return "review"
    const curve = PUMP_SDK.decodeBondingCurve(curveInfo)
    if (curve.isMayhemMode || curve.isCashbackCoin || curve.isHolderReward) return "review"
    const existing = decode(destInfo ?? null, mint)
    const desired = rewriteFeeShareholders({
      bwamShareholders: original.shareholders,
      treasuryWallet,
      bwamWallet,
    })
    // A freshly initialized config can still contain the source's default
    // 100% self-share. Keep watching it until there is a real split to mirror.
    if (!existing && desired.length === 1 && desired[0]!.address.equals(treasuryWallet))
      return "pending"
    if (existing && sharesEqual(existing.shareholders, desired)) return "verified"

    if (job.signature) {
      const {
        value: [status],
      } = await connection.getSignatureStatuses([job.signature], {
        searchTransactionHistory: true,
      })
      // A landed, conflicting change needs review, never a loop of paid writes.
      if (status?.err || status?.confirmationStatus === "finalized") return "review"
      if (status || (await connection.getBlockHeight("finalized")) <= Number(job.valid_until))
        return "pending"
    }
    if (
      !payer.publicKey.equals(treasuryWallet) ||
      !curve.creator.equals(existing ? dest : treasuryWallet) ||
      (existing && (existing.adminRevoked || !existing.admin.equals(treasuryWallet)))
    )
      return "review"

    const native =
      curve.quoteMint.equals(PublicKey.default) || curve.quoteMint.equals(NATIVE_MINT)
    const quoteMint = native ? NATIVE_MINT : curve.quoteMint
    const quoteTokenProgram = native
      ? TOKEN_PROGRAM_ID
      : (await connection.getAccountInfo(quoteMint, "confirmed"))?.owner
    if (
      !quoteTokenProgram ||
      (!quoteTokenProgram.equals(TOKEN_PROGRAM_ID) &&
        !quoteTokenProgram.equals(TOKEN_2022_PROGRAM_ID))
    )
      return "review"
    const sweep = { payer: payer.publicKey, mint, quoteMint, quoteTokenProgram }
    const instructions = []
    if (!curve.creatorFee.isZero())
      instructions.push(
        await PUMP_SDK.sweepCreatorFeeInstruction({ ...sweep, creator: curve.creator }),
      )
    const pair = curve.complete ? canonicalPumpPoolPdaWithQuote(mint, quoteMint) : null
    if (pair) {
      const amm = await getPumpAmmProgram(connection).account.pool.fetchNullable(
        pair,
        "confirmed",
      )
      if (!amm) return "pending"
      if (!amm.creatorFees.isZero())
        instructions.push(
          await PUMP_SDK.sweepPoolCreatorFeeInstruction({
            ...sweep,
            coinCreator: amm.coinCreator,
          }),
        )
    }
    if (!existing)
      instructions.push(
        await PUMP_SDK.createFeeSharingConfig({ creator: treasuryWallet, mint, pool: pair }),
      )
    const params = {
      authority: treasuryWallet,
      mint,
      currentShareholders: existing
        ? existing.shareholders.map((s) => s.address)
        : [treasuryWallet],
      newShareholders: desired,
      bondingCurveComplete: curve.complete,
    }
    instructions.push(
      native
        ? await PUMP_SDK.updateFeeShares(params)
        : await PUMP_SDK.updateFeeSharesV2({ ...params, quoteMint, quoteTokenProgram }),
    )
    await sendViaHeliusSender({
      connection,
      payer,
      instructions,
      senderUrl,
      heliusApiKey,
      tipLamports,
      priorityFeeMicroLamports,
      preflight: true,
      beforeSubmit: save,
    })
    // Re-read the recipient addresses and percentages on the next pass.
    return "pending"
  }

  const queue = createFeeQueue(pool, treasuryWallet.toBase58(), bwamWallet.toBase58(), inspect)
  return {
    start() {
      if (!dryRun) queue.start()
    },
    stop: queue.stop,
    enqueue(event: BwamCreateEvent, mint: string) {
      if (dryRun || event.holderReward || mirrorSkipReason(event)) return
      return queue.enqueue(mint, event.mint)
    },
  }
}
