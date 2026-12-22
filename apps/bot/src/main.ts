import { payerDelta } from "./sender/receipt.js"
import { OnlinePumpSdk, PUMP_PROGRAM, mirrorSkipReason } from "@echo/shared"
import { Connection, PublicKey } from "@solana/web3.js"
import { startFeeClaimer } from "./fees/creator-claims.js"
import { loadBotConfig } from "./config/env.js"
import { createCloneDeployer } from "./cloner/clone-deployer.js"
import { startBwamDetector } from "./detector/yellowstone-detector.js"
import {
  createDb,
  insertDeploy,
  logDetected,
  recordTreasurySnapshot,
  recordBurn,
  recordSale,
  statusFromDryRun,
} from "@echo/db"
import { createFeeMirror } from "./fees/fee-mirror.js"
import { createPositionManager } from "./positions/position-manager.js"
import { createBuybackBurn } from "./reinvest/buyback-burn.js"
import { createTreasuryService } from "./treasury/treasury-service.js"

async function main(): Promise<void> {
  const config = loadBotConfig()
  if (config.killSwitch) {
    console.error("[echo] KILL_SWITCH=true — exiting")
    process.exit(1)
  }

  const connection = new Connection(config.rpcUrl, {
    commitment: "processed",
    wsEndpoint: config.rpcUrl.replace(/^http/, "ws"),
  })
  const onlineSdk = new OnlinePumpSdk(connection)
  const { pool } = createDb(config.databaseUrl)

  const treasury = createTreasuryService({
    connection,
    treasuryWallet: config.treasuryWallet,
    retainerSol: config.retainerSol,
    maxDevBuySol: config.maxDevBuySol,
  })

  if (pool) {
    const spent = await pool.query<{ total: string }>(
      "SELECT coalesce(sum(dev_buy_lamports),0)::text AS total FROM deploys " +
        "WHERE status='cloned' AND our_signature IS NOT NULL AND " +
        "created_at >= date_trunc('day', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'",
    )
    treasury.recordSpend(BigInt(spent.rows[0]?.total ?? "0"))
  }

  const buyback = createBuybackBurn({
    onBurn: async (mint, tokensBurned, signature, decimals, supply) => {
      const spent = -(await payerDelta(connection, signature))
      if (spent > 0n)
        await recordBurn(pool, {
          mint,
          tokensBurned,
          signature,
          decimals,
          supply,
          lamportsSpent: spent,
        })
    },
    connection,
    payer: config.keypair,
    mainCoinMint: config.mainCoinMint,
    onlineSdk,
    senderUrl: config.senderUrl,
    heliusApiKey: config.heliusApiKey,
    tipLamports: config.senderTipLamports,
    priorityFeeMicroLamports: config.priorityFeeMicroLamports,
    slippageBps: config.slippageBps,
    dryRun: config.dryRun,
  })

  const positions = createPositionManager({
    jupiterApiKey: config.jupiterApiKey,
    connection,
    payer: config.keypair,
    onlineSdk,
    sellLadder: config.sellLadder,
    slippageBps: config.slippageBps,
    senderUrl: config.senderUrl,
    heliusApiKey: config.heliusApiKey,
    tipLamports: config.senderTipLamports,
    priorityFeeMicroLamports: config.priorityFeeMicroLamports,
    dryRun: config.dryRun,
    onSale: (sale) => {
      void recordSale(pool, sale).catch(() =>
        console.error("[db] sale not saved", sale.signature),
      )
    },
    onSellProfit: async (lamports) => {
      await buyback.executeBuyback(lamports)
    },
  })

  const cloner = createCloneDeployer({
    jupiterApiKey: config.jupiterApiKey,
    slippageBps: config.slippageBps,
    connection,
    payer: config.keypair,
    treasuryWallet: config.treasuryWallet,
    onlineSdk,
    senderUrl: config.senderUrl,
    heliusApiKey: config.heliusApiKey,
    tipLamports: config.senderTipLamports,
    priorityFeeMicroLamports: config.priorityFeeMicroLamports,
    dryRun: config.dryRun,
  })

  const feeMirror = createFeeMirror({
    pool,
    connection,
    payer: config.keypair,
    treasuryWallet: config.treasuryWallet,
    bwamWallet: config.bwamWallet,
    senderUrl: config.senderUrl,
    heliusApiKey: config.heliusApiKey,
    tipLamports: config.senderTipLamports,
    priorityFeeMicroLamports: config.priorityFeeMicroLamports,
    dryRun: config.dryRun,
  })

  await cloner.warmCaches()
  feeMirror.start()
  console.info(`[echo] bot online dryRun=${config.dryRun} pump=${PUMP_PROGRAM.toBase58()}`)

  const detector = await startBwamDetector({
    endpoint: config.grpcEndpoint,
    xToken: config.grpcToken,
    bwamWallet: config.bwamWallet,
    onCreate: async (event, detectedAtMs) => {
      console.info(`[detect] ${event.symbol} mint=${event.mint} slot=${event.slot}`)
      await logDetected(pool, event)

      const skip = (reason: string) =>
        insertDeploy(pool, {
          event,
          bwamSignature: event.signature,
          bwamMint: event.mint,
          ourMint: null,
          ourSignature: null,
          name: event.name,
          symbol: event.symbol,
          uri: event.uri,
          devBuyLamports: 0,
          slotDelta: null,
          detectToSendMs: Date.now() - detectedAtMs,
          status: "skipped",
          error: reason,
        })
      const excluded = mirrorSkipReason(event)
      if (excluded) return skip(excluded)

      let treasuryState = await treasury.refresh()
      await recordTreasurySnapshot(pool, {
        balanceLamports: treasuryState.balanceLamports,
        retainerLamports: treasuryState.retainerLamports,
        availableLamports: treasuryState.devBuyLamports,
        dailySpentLamports: treasuryState.dailySpentLamports,
      })

      if (treasuryState.buybackSurplusLamports > 0n && config.mainCoinMint) {
        await buyback.executeBuyback(treasuryState.buybackSurplusLamports)
        treasuryState = await treasury.refresh()
      }

      if (treasuryState.devBuyLamports <= 0n) return skip("insufficient_treasury")

      try {
        const clone = await cloner.cloneBwamDeploy({
          event,
          treasury: treasuryState,
          detectedAtMs,
        })
        if (!clone.ourMint) return

        if (!clone.dryRun && clone.devBuyLamports > 0)
          treasury.recordSpend(BigInt(clone.devBuyLamports))

        if (clone.signature && !clone.dryRun) await feeMirror.enqueue(event, clone.ourMint)
        positions.registerPosition({
          mint: new PublicKey(clone.ourMint),
          tokenAmount: clone.tokenAmount,
          costBasisLamports: BigInt(clone.devBuyLamports),
        })

        await insertDeploy(pool, {
          event,
          bwamSignature: event.signature,
          bwamMint: event.mint,
          ourMint: clone.ourMint,
          ourSignature: clone.signature,
          name: event.name,
          symbol: event.symbol,
          uri: event.uri,
          devBuyLamports: clone.devBuyLamports,
          slotDelta: null,
          detectToSendMs: clone.detectToSendMs,
          status: statusFromDryRun(clone.dryRun),
          error: null,
        })
        const updated = await treasury.refresh().catch(() => null)
        if (updated)
          await recordTreasurySnapshot(pool, {
            balanceLamports: updated.balanceLamports,
            retainerLamports: updated.retainerLamports,
            availableLamports: updated.devBuyLamports,
            dailySpentLamports: updated.dailySpentLamports,
          })
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err)
        console.error("[clone] failed", message)
        await insertDeploy(pool, {
          event,
          bwamSignature: event.signature,
          bwamMint: event.mint,
          ourMint: null,
          ourSignature: null,
          name: event.name,
          symbol: event.symbol,
          uri: event.uri,
          devBuyLamports: Number(treasuryState.devBuyLamports),
          slotDelta: null,
          detectToSendMs: Date.now() - detectedAtMs,
          status: "failed",
          error: message,
        })
      }
    },
  })

  function reportMode() {
    void pool
      ?.query(
        "INSERT INTO settings(key,value,updated_at) VALUES ($1,'{}'::jsonb,now()) " +
          "ON CONFLICT(key) DO UPDATE SET updated_at=now()",
        ["trading:" + config.bwamWallet.toBase58()],
      )
      .catch(() => console.error("[db] worker heartbeat unavailable"))
  }
  reportMode()
  setInterval(() => {
    reportMode()
    void positions.evaluateAll()
  }, 15_000)

  const stopClaims = startFeeClaimer(config, connection, onlineSdk)

  const shutdown = (): void => {
    feeMirror.stop()
    stopClaims()
    detector.close()
    process.exit(0)
  }
  process.on("SIGINT", shutdown)
  process.on("SIGTERM", shutdown)
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
