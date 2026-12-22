import { PublicKey } from "@solana/web3.js"
import type { BwamCreateEvent } from "./types.js"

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
  const value = buf.subarray(start, start + len).toString("utf8")
  return { value, next: start + len }
}

function decodeCreateV2Data(data: Buffer): {
  name: string
  symbol: string
  uri: string
  creator: PublicKey
  isMayhemMode: boolean
} | null {
  if (data.length < 8) return null
  const disc = data.subarray(0, 8)
  if (!disc.equals(CREATE_V2_DISC)) return null
  let offset = 8
  const name = readBorshString(data, offset)
  offset = name.next
  const symbol = readBorshString(data, offset)
  offset = symbol.next
  const uri = readBorshString(data, offset)
  offset = uri.next
  const creator = new PublicKey(data.subarray(offset, offset + 32))
  offset += 32
  const isMayhemMode = data[offset] === 1
  return {
    name: name.value,
    symbol: symbol.value,
    uri: uri.value,
    creator,
    isMayhemMode,
  }
}

function keyAt(keys: Uint8Array[], index: number): PublicKey {
  const k = keys[index]
  if (!k) throw new Error(`Missing account key at ${index}`)
  return new PublicKey(k)
}

/**
 * Estimate SOL spent on pump buy instructions in the same tx (balance deltas on signer).
 */
export function estimateDevBuyLamports(meta: {
  preBalances: number[]
  postBalances: number[]
  fee: number
}, signerIndex: number): number {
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
    if (mintIndex === undefined) continue
    const mint = keyAt(
      transaction.message.accountKeys,
      mintIndex,
    )
    const devBuyLamports = meta
      ? estimateDevBuyLamports(meta, signerIndex)
      : 0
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
      holderReward: false,
    }
  }
  return null
}

/** @internal for tests */
export const _decodeCreateV2Data = decodeCreateV2Data