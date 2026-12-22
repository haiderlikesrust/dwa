import { PublicKey } from "@solana/web3.js"
import { NATIVE_MINT, TOKEN_2022_PROGRAM_ID, TOKEN_PROGRAM_ID } from "@solana/spl-token"
import type { BwamCreateEvent } from "./types.js"

const USDC = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
const CREATE_V2_DISC = Buffer.from([0xd6, 0x90, 0x4c, 0xec, 0x5f, 0x8b, 0x31, 0xb4])

interface CompiledIx {
  programIdIndex: number
  accounts: number[]
  data: Uint8Array
}

interface ParsedTx {
  message: {
    accountKeys: Uint8Array[]
    instructions: CompiledIx[]
  }
}

function readBorshString(buf: Buffer, offset: number): { value: string; next: number } {
  const len = buf.readUInt32LE(offset)
  const start = offset + 4
  if (len > buf.length - start) throw new RangeError("Truncated string")
  const value = buf.subarray(start, start + len).toString("utf8")
  return { value, next: start + len }
}

// The IDL's OptionBool and OptionU64 are tuple wrappers, not tagged Options.
// Only complete trailing fields may be omitted by older create_v2 clients.
function decodeCreateV2Data(data: Buffer) {
  if (!data.subarray(0, 8).equals(CREATE_V2_DISC)) return null
  try {
    const name = readBorshString(data, 8)
    const symbol = readBorshString(data, name.next)
    const uri = readBorshString(data, symbol.next)
    const flags = data.subarray(uri.next + 32)
    if (![1, 2, 10, 11].includes(flags.length)) return null
    if ([flags[0], flags[1], flags[10]].some((f) => f !== undefined && f !== 0 && f !== 1))
      return null
    const bps = flags.length >= 10 ? flags.readBigUInt64LE(2) : 0n
    if (bps > 10000n) return null
    return {
      name: name.value,
      symbol: symbol.value,
      uri: uri.value,
      creator: new PublicKey(data.subarray(uri.next, uri.next + 32)),
      isMayhemMode: flags[0] === 1,
      cashback: flags[1] === 1,
      creatorFeeBps: Number(bps),
      holderReward: flags[10] === 1,
    }
  } catch {
    return null
  }
}

export function mirrorSkipReason(event: BwamCreateEvent) {
  if (event.isMayhemMode !== false) return "mayhem_excluded"
  if (event.cashback !== false) return "cashback_deprecated"
  return null
}

/**
 * Estimate SOL spent on pump buy instructions in the same tx (balance deltas on signer).
 */
export function estimateDevBuyLamports(
  meta: {
    preBalances: number[]
    postBalances: number[]
    fee: number
  },
  signerIndex: number,
): number {
  const pre = meta.preBalances[signerIndex] ?? 0
  const post = meta.postBalances[signerIndex] ?? 0
  const delta = pre - post - (meta.fee ?? 0)
  return delta > 0 ? delta : 0
}

/**
 * Scan transaction for pump create_v2 invoked by bwam wallet.
 */
export function parseBwamCreateFromTx({
  signature,
  slot,
  transaction,
  meta,
  pumpProgramId,
  bwamWallet,
}: {
  signature: string
  slot: number
  transaction: ParsedTx
  meta: {
    preBalances: number[]
    postBalances: number[]
    fee: number
    err: unknown
  } | null
  pumpProgramId: PublicKey
  bwamWallet: PublicKey
}): BwamCreateEvent | null {
  if (meta?.err) return null
  const keys = transaction.message.accountKeys.map((k) => new PublicKey(k))
  const pumpStr = pumpProgramId.toBase58()

  let signerIndex = -1
  for (let i = 0; i < keys.length; i++) {
    if (keys[i]?.equals(bwamWallet)) {
      signerIndex = i
      break
    }
  }
  if (signerIndex < 0) return null

  for (const ix of transaction.message.instructions) {
    const programKey = keys[ix.programIdIndex]
    if (!programKey || programKey.toBase58() !== pumpStr) continue
    const decoded = decodeCreateV2Data(Buffer.from(ix.data))
    if (!decoded) continue
    const mintIndex = ix.accounts[0]
    if (mintIndex === undefined || ix.accounts[5] !== signerIndex) continue
    const mint = keys[mintIndex]
    if (!mint || ix.accounts.length < 16) continue
    // The optional quote triplet starts after the 16 fixed accounts.
    // Extra accounts for a nested Pump quote are resolved afresh by the SDK.
    const custom = ix.accounts.length > 16
    const quoteMint = custom ? keys[ix.accounts[16]!] : NATIVE_MINT
    const program = custom ? keys[ix.accounts[18]!] : TOKEN_PROGRAM_ID
    if (!quoteMint || !program || (custom && !keys[ix.accounts[17]!])) continue
    if (!program.equals(TOKEN_PROGRAM_ID) && !program.equals(TOKEN_2022_PROGRAM_ID)) continue
    const native = quoteMint.equals(NATIVE_MINT) || quoteMint.equals(PublicKey.default)
    if (native && !program.equals(TOKEN_PROGRAM_ID)) continue
    const pair = native ? "SOL" : quoteMint.equals(USDC) ? "USDC" : "custom"
    const devBuyLamports = meta && native ? estimateDevBuyLamports(meta, signerIndex) : 0
    return {
      signature,
      slot,
      mint: mint.toBase58(),
      name: decoded.name,
      symbol: decoded.symbol,
      uri: decoded.uri,
      creator: decoded.creator.toBase58(),
      isMayhemMode: decoded.isMayhemMode,
      isCreateV2: true,
      devBuyLamports,
      holderReward: decoded.holderReward,
      cashback: decoded.cashback,
      // Pump ignores a supplied custom rate for SOL and USDC. Quote with the schedule.
      creatorFeeBps: pair === "custom" ? decoded.creatorFeeBps : 0,
      pair,
      quoteMint: (native ? NATIVE_MINT : quoteMint).toBase58(),
      quoteTokenProgram: program.toBase58(),
    }
  }
  return null
}

/** @internal for tests */
export const _decodeCreateV2Data = decodeCreateV2Data
