import assert from "node:assert/strict"
import test from "node:test"
import { createTreasuryService } from "../dist/treasury/treasury-service.js"

test("daily spending is reported but never reduces the next launch budget", async () => {
  const sol = 1_000_000_000n
  let balance = 9_000_000_000
  const treasury = createTreasuryService({
    connection: { getBalance: async () => balance },
    treasuryWallet: {},
    retainerSol: 0.5,
    maxDevBuySol: 8,
  })
  treasury.recordSpend(56n * sol)
  const state = await treasury.refresh()
  assert.equal(state.dailySpentLamports, 56n * sol)
  assert.equal(state.devBuyLamports, 8n * sol)
  assert.equal(state.buybackSurplusLamports, sol / 2n)
  balance = 1_500_000_000
  assert.equal((await treasury.refresh()).devBuyLamports, sol)
  balance = 500_000_000
  assert.equal((await treasury.refresh()).devBuyLamports, 0n)
})
