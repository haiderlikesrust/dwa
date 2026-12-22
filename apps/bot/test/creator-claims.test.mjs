import test from "node:test"
import assert from "node:assert/strict"
import { setImmediate } from "node:timers/promises"
import { Connection, Keypair, PublicKey } from "@solana/web3.js"
import { NATIVE_MINT } from "@solana/spl-token"
import BN from "bn.js"
import { startFeeClaimer } from "../dist/fees/creator-claims.js"

test("dry run, disabled claims and kill switch never initialize the signer", () => {
  for (const flag of [
    { dryRun: true },
    { killSwitch: true },
    { claimCreatorFees: false },
  ]) {
    const config = {
      dryRun: false,
      killSwitch: false,
      claimCreatorFees: true,
      ...flag,
      get keypair() {
        throw new Error("signer accessed")
      },
    }
    startFeeClaimer(config, null, null)()
  }
})

test("checks every ten seconds and skips empty, foreign and unprofitable claims", async (t) => {
  t.mock.timers.enable({ apis: ["setInterval"] })
  const keypair = Keypair.generate()
  const creator = keypair.publicKey
  const config = {
    keypair,
    mainCoinMint: Keypair.generate().publicKey,
    treasuryWallet: creator,
    claimCreatorFees: true,
    dryRun: false,
    killSwitch: false,
  }
  let checks = 0,
    simulations = 0,
    sends = 0,
    confirmations = 0
  const connection = new Connection("http://127.0.0.1:8899")
  connection.getLatestBlockhash = async () => ({
    blockhash: PublicKey.default.toBase58(),
    lastValidBlockHeight: 42,
  })
  connection.getBalance = async () => 100000
  connection.simulateTransaction = async () => ({
    value: {
      err: null,
      accounts: [{ lamports: ++simulations === 1 ? 99999 : 101000 }],
    },
  })
  connection.sendTransaction = async () => {
    sends++
    return "mock"
  }
  connection.confirmTransaction = async () => {
    confirmations++
    return { value: { err: null } }
  }
  const sdk = {
    fetchBondingCurve: async () => ({
      creator: ++checks === 1 ? PublicKey.default : creator,
      quoteMint: NATIVE_MINT,
      creatorFee: new BN(0),
      complete: false,
    }),
    getCreatorVaultQuoteBalances: async () => [
      {
        mint: NATIVE_MINT,
        total: new BN(checks === 2 ? 0 : 10000),
        ammVault: new BN(0),
      },
    ],
  }
  const stop = startFeeClaimer(config, connection, sdk)
  t.mock.timers.tick(9999)
  assert.equal(checks, 0)
  t.mock.timers.tick(1)
  await setImmediate()
  for (let i = 0; i < 3; i++) {
    t.mock.timers.tick(10000)
    await setImmediate()
  }
  stop()
  t.mock.timers.tick(10000)
  assert.deepEqual([checks, simulations, sends, confirmations], [4, 2, 1, 1])
})
