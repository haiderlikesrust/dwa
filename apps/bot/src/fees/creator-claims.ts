import {
  canonicalPumpPoolPda,
  getPumpAmmProgram,
  getPumpProgram,
  PUMP_SDK,
  type OnlinePumpSdk,
} from "@echo/shared"
import {
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
} from "@solana/spl-token"
import {
  PublicKey,
  TransactionMessage,
  VersionedTransaction,
  type Connection,
  type TransactionInstruction,
} from "@solana/web3.js"
import type { BotConfig } from "../config/env.js"

type Settings = Pick<
  BotConfig,
  | "dryRun"
  | "killSwitch"
  | "claimCreatorFees"
  | "keypair"
  | "treasuryWallet"
  | "mainCoinMint"
>

// Direct SOL creator fees only. Never pay to distribute a third party's fees.
export function startFeeClaimer(
  config: Settings,
  connection: Connection,
  sdk: OnlinePumpSdk,
) {
  if (
    config.dryRun !== false ||
    config.killSwitch !== false ||
    config.claimCreatorFees !== true
  )
    return () => {}
  const mint = config.mainCoinMint
  const payer = config.keypair
  const creator = payer.publicKey
  if (!mint || !creator.equals(config.treasuryWallet))
    throw new Error(
      "Creator claims require MAIN_COIN_MINT and the treasury signer",
    )
  const amm = getPumpAmmProgram(connection)
  const pump = getPumpProgram(connection)
  const sweep = {
    payer: creator,
    mint,
    quoteMint: NATIVE_MINT,
    quoteTokenProgram: TOKEN_PROGRAM_ID,
  }

  async function claim() {
    const curve = await sdk.fetchBondingCurve(sweep.mint)
    if (
      !curve.creator.equals(creator) ||
      !(
        curve.quoteMint.equals(PublicKey.default) ||
        curve.quoteMint.equals(NATIVE_MINT)
      )
    )
      return

    const pool = curve.complete
      ? await amm.account.pool.fetchNullable(canonicalPumpPoolPda(sweep.mint))
      : null
    const poolFees =
      pool?.coinCreator.equals(creator) && !pool.creatorFees.isZero()
    const vault = (await sdk.getCreatorVaultQuoteBalances(creator)).find((v) =>
      v.mint.equals(NATIVE_MINT),
    )
    if (!vault) return
    if (curve.creatorFee.isZero() && !poolFees && vault.total.isZero()) return

    const instructions: TransactionInstruction[] = []
    if (!curve.creatorFee.isZero())
      instructions.push(
        await PUMP_SDK.sweepCreatorFeeInstruction({ ...sweep, creator }),
      )
    if (poolFees)
      instructions.push(
        await PUMP_SDK.sweepPoolCreatorFeeInstruction({
          ...sweep,
          coinCreator: creator,
        }),
      )
    if (poolFees || !vault.ammVault.isZero()) {
      // The SDK closes the signer's wrapped SOL account after collecting.
      // Leave an existing account untouched.
      const ata = getAssociatedTokenAddressSync(NATIVE_MINT, creator)
      if (await connection.getAccountInfo(ata))
        throw new Error("Existing WSOL account")
      instructions.push(
        ...(await sdk.collectCoinCreatorFeeInstructions(creator, creator)),
      )
    } else {
      instructions.push(
        await pump.methods
          .collectCreatorFee()
          .accountsPartial({ creator })
          .instruction(),
      )
    }

    const lifetime = await connection.getLatestBlockhash("confirmed")
    const tx = new VersionedTransaction(
      new TransactionMessage({
        payerKey: creator,
        recentBlockhash: lifetime.blockhash,
        instructions,
      }).compileToV0Message(),
    )
    const before = await connection.getBalance(creator, "confirmed")
    const simulation = await connection.simulateTransaction(tx, {
      commitment: "confirmed",
      accounts: { encoding: "base64", addresses: [creator.toBase58()] },
    })
    const after = simulation.value.accounts?.[0]?.lamports
    if (simulation.value.err || after == null || after <= before) return
    tx.sign([payer])
    const signature = await connection.sendTransaction(tx, {
      preflightCommitment: "confirmed",
      maxRetries: 2,
    })
    const result = await connection.confirmTransaction(
      { ...lifetime, signature },
      "confirmed",
    )
    if (result.value.err) throw new Error("Claim failed")
    console.info("[fees] confirmed creator claim", signature)
  }
  let busy = false
  async function tick() {
    if (busy) return
    busy = true
    try {
      await claim()
    } catch {
      console.warn("[fees] creator claim skipped or failed")
    } finally {
      busy = false
    }
  }
  const timer = setInterval(() => void tick(), 10_000)
  return () => clearInterval(timer)
}
