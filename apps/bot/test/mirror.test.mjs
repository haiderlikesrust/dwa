import test from "node:test"
import assert from "node:assert/strict"
import { setImmediate } from "node:timers/promises"
import {
  Keypair,
  PublicKey,
  TransactionInstruction,
  VersionedTransaction,
} from "@solana/web3.js"
import { TOKEN_PROGRAM_ID, NATIVE_MINT, getAssociatedTokenAddressSync } from "@solana/spl-token"
import { getBase64EncodedWireTransaction } from "@solana/kit"
import { createFeeQueue, checkDelay } from "../dist/fees/fee-queue.js"
import { createFeeMirror } from "../dist/fees/fee-mirror.js"
import { createCloneDeployer } from "../dist/cloner/clone-deployer.js"
import { checkedRoute } from "../dist/sender/jupiter.js"
import { compileLargeTransaction } from "../dist/sender/large-transaction.js"
import { sendViaHeliusSender } from "../dist/sender/helius-sender.js"

const payer = Keypair.generate(),
  user = payer.publicKey,
  quoteMint = Keypair.generate().publicKey
const program = new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4")
const lifetime = { blockhash: PublicKey.default.toBase58(), lastValidBlockHeight: 200 }
const params = {
  payer: user,
  quoteMint,
  quoteTokenProgram: TOKEN_PROGRAM_ID,
  amount: 1000n,
  slippageBps: 200,
}
function sample(direction) {
  const [input, output] =
    direction === "buy" ? [NATIVE_MINT, quoteMint] : [quoteMint, NATIVE_MINT]
  const keys = [
    user,
    getAssociatedTokenAddressSync(input, user),
    getAssociatedTokenAddressSync(output, user),
    input,
    output,
    TOKEN_PROGRAM_ID,
    TOKEN_PROGRAM_ID,
    program,
    PublicKey.unique(),
    program,
  ]
  const data = Buffer.alloc(42)
  data.set([187, 100, 250, 204, 49, 196, 175, 20])
  data.writeBigUInt64LE(1000n, 8)
  data.writeBigUInt64LE(3000n, 16)
  data.writeUInt16LE(100, 24)
  return {
    inputMint: input.toBase58(),
    outputMint: output.toBase58(),
    inAmount: "1000",
    outAmount: "3000",
    otherAmountThreshold: "2970",
    slippageBps: 100,
    swapMode: "ExactIn",
    swapInstruction: {
      programId: program.toBase58(),
      data: data.toString("base64"),
      accounts: keys.map((p, i) => ({
        pubkey: p.toBase58(),
        isSigner: i === 0,
        isWritable: i === 1 || i === 2,
      })),
    },
  }
}

test("Mayhem is rejected before accessing the treasury, RPC or Jupiter", async () => {
  const cloner = createCloneDeployer({ dryRun: false })
  await assert.rejects(
    cloner.cloneBwamDeploy({ event: { isMayhemMode: true, cashback: false } }),
    /mayhem_excluded/,
  )
  await assert.rejects(
    createCloneDeployer({ dryRun: true }).cloneBwamDeploy({
      event: { isMayhemMode: false, cashback: false, quoteMint: quoteMint.toBase58() },
    }),
    /Dry run/,
  )
})

test("dry run, holder rewards and excluded launches cannot enqueue fee changes", async () => {
  for (const dryRun of [true, false]) {
    let reads = 0
    const worker = createFeeMirror({
      dryRun,
      payer,
      treasuryWallet: user,
      bwamWallet: quoteMint,
      connection: {
        getMultipleAccountsInfo: async () => {
          reads++
          return []
        },
      },
    })
    const plain = { mint: quoteMint.toBase58(), isMayhemMode: false, cashback: false }
    if (dryRun) await worker.enqueue(plain, user.toBase58())
    await worker.enqueue({ ...plain, holderReward: true }, user.toBase58())
    await worker.enqueue({ ...plain, isMayhemMode: true }, user.toBase58())
    await setImmediate()
    worker.stop()
    assert.equal(reads, 0)
  }
})

test("pending fee splits survive the old cutoff, deduplicate and stop after verification", async (t) => {
  t.mock.timers.enable({ apis: ["Date", "setTimeout"], now: 0 })
  const checks = []
  const queue = createFeeQueue(null, "treasury", "src", async (job) => {
    checks.push(job.attempts)
    return Date.now() >= 65000 ? "verified" : "pending"
  })
  await queue.enqueue("dest", "src")
  await queue.enqueue("dest", "src")
  for (let i = 0; i < 100; i++) {
    await setImmediate()
    t.mock.timers.tick(1000)
  }
  queue.stop()
  assert.ok(checks.length > 12)
  assert.deepEqual(
    checks,
    Array.from({ length: checks.length }, (_, i) => i + 1),
  )
  assert.equal(checkDelay(10000), 900000)
})

test("Jupiter swaps use a conservative output floor in either direction", () => {
  for (const direction of ["buy", "sell"]) {
    const route = checkedRoute(sample(direction), { ...params, direction })
    assert.equal(route.floor, 2970n)
    assert.equal(route.setup.length, direction === "buy" ? 4 : 2)
  }
})
test("refuse modified swap amounts, signers, destinations, slippage and program", () => {
  for (const change of [
    (r) => (r.swapInstruction.programId = user.toBase58()),
    (r) => (r.swapInstruction.accounts[2].pubkey = user.toBase58()),
    (r) => (r.swapInstruction.accounts[7].isSigner = true),
    (r) => (r.slippageBps = 101),
    (r) => (r.otherAmountThreshold = "1"),
    (r) => {
      const data = Buffer.from(r.swapInstruction.data, "base64")
      data[8]++
      r.swapInstruction.data = data.toString("base64")
    },
  ]) {
    const r = sample("buy")
    change(r)
    assert.throws(() => checkedRoute(r, { ...params, direction: "buy" }))
  }
})

const large = new TransactionInstruction({
  programId: program,
  keys: Array.from({ length: 44 }, () => ({
    pubkey: PublicKey.unique(),
    isSigner: false,
    isWritable: true,
  })),
  data: Buffer.alloc(16),
})
test("v1 preserves a large atomic instruction list and converts priority price into a total fee", () => {
  const route = checkedRoute(sample("buy"), { ...params, direction: "buy" })
  const ixs = [...route.setup, route.swap, route.close, large]
  const tx = compileLargeTransaction(user, ixs, lifetime, 1400000, 500000)
  const bytes = Buffer.from(getBase64EncodedWireTransaction(tx), "base64")
  assert.ok(bytes.length > 1232 && bytes.length <= 4096)
  const decoded = VersionedTransaction.deserialize(bytes)
  assert.equal(decoded.version, 1)
  assert.equal(decoded.message.transactionConfig.priorityFee, 700000)
  assert.equal(decoded.message.compiledInstructions.length, ixs.length)
  assert.throws(() =>
    compileLargeTransaction(user, Array(60).fill(large), lifetime, 1400000, 0),
  )
})
test("failed v1 preflight with an offline test key prevents all submissions", async (t) => {
  let calls = 0
  t.mock.method(globalThis, "fetch", async (_, opts) => {
    const req = JSON.parse(opts.body)
    assert.equal(req.method, "simulateTransaction")
    const tx = VersionedTransaction.deserialize(Buffer.from(req.params[0], "base64"))
    assert.equal(tx.version, 1)
    assert.ok(tx.signatures[0].some((x) => x !== 0))
    calls++
    return Response.json({
      jsonrpc: "2.0",
      id: req.id,
      result: { context: { slot: 2 }, value: { err: "InvalidAccountForFee" } },
    })
  })
  await assert.rejects(
    sendViaHeliusSender({
      connection: {
        rpcEndpoint: "https://example.invalid",
        getLatestBlockhash: async () => lifetime,
      },
      payer,
      instructions: [large],
      tipLamports: 1000000,
      priorityFeeMicroLamports: 500000,
    }),
    /simulation failed/,
  )
  assert.equal(calls, 1)
})
