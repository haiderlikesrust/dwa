import {
  createAssociatedTokenAccountIdempotentInstruction,
  createAssociatedTokenAccountInstruction,
  createCloseAccountInstruction,
  createSyncNativeInstruction,
  getAssociatedTokenAddressSync,
  NATIVE_MINT,
  TOKEN_PROGRAM_ID,
  TOKEN_2022_PROGRAM_ID,
} from "@solana/spl-token"
import { PublicKey, SystemProgram, TransactionInstruction } from "@solana/web3.js"
import { z } from "zod"

const program = new PublicKey("JUP6LkbZbjS1jKKwapdHNy74zcZ3tLUZoi5QNyVTaV4")
const units = z
  .string()
  .regex(/^[1-9][0-9]{0,19}$/)
  .transform((v) => BigInt(v))
const responseSchema = z.object({
  inputMint: z.string(),
  outputMint: z.string(),
  inAmount: units,
  outAmount: units,
  otherAmountThreshold: units,
  swapMode: z.literal("ExactIn"),
  slippageBps: z.number().int(),
  swapInstruction: z.object({
    programId: z.string(),
    accounts: z
      .array(
        z.object({
          pubkey: z.string(),
          isSigner: z.boolean(),
          isWritable: z.boolean(),
        }),
      )
      .max(96),
    data: z.string().max(2048),
  }),
})

export type SwapSettings = {
  jupiterApiKey: string
  slippageBps: number
}
type Params = SwapSettings & {
  payer: PublicKey
  direction: "buy" | "sell"
  quoteMint: PublicKey
  quoteTokenProgram: PublicKey
  amount: bigint
}

// Use the aggregator IDL to verify the exact-in instruction, independently of
// the JSON amounts. Never sign API-supplied setup, cleanup, transfers or tips.
export function checkedRoute(raw: unknown, params: Params) {
  const { payer, direction, quoteMint, quoteTokenProgram, amount } = params
  if (
    ![TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID].some((p) => p.equals(quoteTokenProgram)) ||
    quoteMint.equals(NATIVE_MINT) ||
    amount <= 0n
  )
    throw new Error("Invalid quote pair")
  const buying = direction === "buy"
  const input = buying ? NATIVE_MINT : quoteMint,
    output = buying ? quoteMint : NATIVE_MINT
  const wsol = getAssociatedTokenAddressSync(NATIVE_MINT, payer)
  const quote = getAssociatedTokenAddressSync(quoteMint, payer, false, quoteTokenProgram)
  const source = buying ? wsol : quote,
    destination = buying ? quote : wsol
  const r = responseSchema.parse(raw)
  const ix = r.swapInstruction
  const keys = ix.accounts.map((k) => ({ ...k, pubkey: new PublicKey(k.pubkey) }))
  const data = Buffer.from(ix.data, "base64")
  const disc = data.subarray(0, 8).join(",")
  const shared = disc === "209,152,83,147,124,254,216,233"
  if (!shared && disc !== "187,100,250,204,49,196,175,20")
    throw new Error("Unsupported Jupiter route")
  const offset = shared ? 9 : 8
  const auth = shared ? 1 : 0
  const expected = [
    payer,
    source,
    destination,
    input,
    output,
    buying ? TOKEN_PROGRAM_ID : quoteTokenProgram,
    buying ? quoteTokenProgram : TOKEN_PROGRAM_ID,
    program,
  ]
  const indices = shared ? [1, 2, 5, 6, 7, 8, 9, 11] : [0, 1, 2, 3, 4, 5, 6, 9]
  if (
    ix.programId !== program.toBase58() ||
    r.inAmount !== amount ||
    r.inputMint !== input.toBase58() ||
    r.outputMint !== output.toBase58() ||
    r.slippageBps < 0 ||
    r.slippageBps > Math.min(100, params.slippageBps) ||
    !keys[auth]?.isSigner ||
    keys.some((k, i) => i !== auth && k.isSigner) ||
    indices.some((idx, i) => !keys[idx]?.pubkey.equals(expected[i]!)) ||
    (!shared && !keys[7]?.pubkey.equals(program) && !keys[7]?.pubkey.equals(destination)) ||
    data.length < offset + 26 ||
    data.readBigUInt64LE(offset) !== amount ||
    data.readBigUInt64LE(offset + 8) !== r.outAmount ||
    data.readUInt16LE(offset + 16) !== r.slippageBps ||
    data.readUInt32LE(offset + 18) !== 0
  )
    throw new Error("Unexpected Jupiter swap instruction")
  const floor = (r.outAmount * BigInt(10000 - r.slippageBps)) / 10000n
  if (!floor || r.otherAmountThreshold < floor || r.otherAmountThreshold > floor + 1n)
    throw new Error("Invalid Jupiter minimum output")
  // Non-idempotent creation ensures a pre-existing wrapped SOL balance cannot
  // be spent or closed. Everything below goes in the same transaction as Pump.
  const setup = [
    createAssociatedTokenAccountInstruction(payer, wsol, payer, NATIVE_MINT),
    createAssociatedTokenAccountIdempotentInstruction(
      payer,
      quote,
      payer,
      quoteMint,
      quoteTokenProgram,
    ),
  ]
  if (buying)
    setup.push(
      SystemProgram.transfer({ fromPubkey: payer, toPubkey: wsol, lamports: amount }),
      createSyncNativeInstruction(wsol),
    )
  return {
    floor,
    setup,
    swap: new TransactionInstruction({ keys, programId: program, data }),
    close: createCloseAccountInstruction(wsol, payer, payer),
  }
}

export async function buildSwap(params: Params) {
  const { jupiterApiKey, quoteMint, amount, direction, slippageBps, payer } = params
  if (amount <= 0n) throw new Error("Jupiter route unavailable")
  const buying = direction === "buy"
  const query = new URLSearchParams({
    inputMint: (buying ? NATIVE_MINT : quoteMint).toBase58(),
    outputMint: (buying ? quoteMint : NATIVE_MINT).toBase58(),
    amount: amount.toString(),
    taker: payer.toBase58(),
    slippageBps: String(Math.min(100, slippageBps)),
    wrapAndUnwrapSol: "false",
    maxAccounts: "24",
  })
  const res = await fetch("https://api.jup.ag/swap/v2/build?" + query, {
    headers: jupiterApiKey ? { "x-api-key": jupiterApiKey } : {},
    redirect: "error",
    signal: AbortSignal.timeout(6500),
  })
  if (!res.ok) throw new Error("Jupiter route unavailable (" + res.status + ")")
  const route = checkedRoute(await res.json(), params)
  return route
}
