import test from "node:test"
import assert from "node:assert/strict"
import { Keypair, VersionedTransaction } from "@solana/web3.js"
import bs58 from "bs58"
import { sendViaHeliusSender, UnknownOutcome } from "../dist/sender/helius-sender.js"
import { payerDelta } from "../dist/sender/receipt.js"

test("sender verifies its own signature and confirmation before reporting success", async (t) => {
  const payer = Keypair.generate()
  const blockhash = Keypair.generate().publicKey.toBase58()
  let signature, failed = false, mismatch = false
  t.mock.method(globalThis, "fetch", async (url, options) => {
    assert.equal(url.searchParams.get("test"), "1")
    const tx = VersionedTransaction.deserialize(Buffer.from(JSON.parse(options.body).params[0], "base64"))
    signature = bs58.encode(tx.signatures[0])
    return { ok: true, json: async () => ({result: mismatch ? "wrong" : signature}) }
  })
  const connection = {
    getLatestBlockhash: async () => ({blockhash, lastValidBlockHeight: 42}),
    confirmTransaction: async (strategy, level) => {
      assert.equal(strategy.signature, signature)
      assert.equal(strategy.lastValidBlockHeight, 42)
      assert.equal(level, "confirmed")
      return {value: {err: failed ? "failed" : null}}
    }
  }
  const send = () => sendViaHeliusSender({connection, payer, instructions: [], senderUrl:"https://example.invalid/?test=1", heliusApiKey:"mock", tipLamports: 1000000, priorityFeeMicroLamports: 500000})
  assert.equal(await send(), signature)
  failed = true
  await assert.rejects(send, /Transaction failed/)
  mismatch = true
  await assert.rejects(send, UnknownOutcome)
})

test("net proceeds use the confirmed payer balance and reject failed receipts", async () => {
  const meta = {preBalances:[100],postBalances:[124],err:null}
  const connection = {getTransaction: async () => ({meta})}
  assert.equal(await payerDelta(connection, "test"), 24n)
  meta.err = "failed"
  await assert.rejects(payerDelta(connection, "test"), /Cannot verify/)
})
