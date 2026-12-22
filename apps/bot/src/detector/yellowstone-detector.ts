import { parseBwamCreateFromTx, PUMP_PROGRAM, type BwamCreateEvent } from "@echo/shared"
import bs58 from "bs58"
import * as YellowstoneGrpc from "@triton-one/yellowstone-grpc"
import type { SubscribeUpdate } from "@triton-one/yellowstone-grpc"
import type { PublicKey } from "@solana/web3.js"

const { CommitmentLevel } = YellowstoneGrpc

type GeyserStream = {
  on(event: string, cb: (...args: unknown[]) => void): void
  write(request: unknown, cb: (err: Error | null | undefined) => void): void
  end(): void
}

type YellowstoneClientCtor = new (
  endpoint: string,
  xToken: string | undefined,
  channelOptions?: { grpcMaxDecodingMessageSize?: number },
) => {
  subscribe: () => Promise<GeyserStream>
}

const YellowstoneClient = (YellowstoneGrpc as unknown as { default: YellowstoneClientCtor })
  .default

export type OnBwamCreate = (
  event: BwamCreateEvent,
  detectedAtMs: number,
) => void | Promise<void>

/**
 * Subscribe to BWAM transactions via Yellowstone gRPC (processed commitment).
 */
export async function startBwamDetector({
  endpoint,
  xToken,
  bwamWallet,
  onCreate,
}: {
  endpoint: string
  xToken: string
  bwamWallet: PublicKey
  onCreate: OnBwamCreate
}): Promise<{ close: () => void }> {
  const client = new YellowstoneClient(endpoint, xToken, {
    grpcMaxDecodingMessageSize: 64 * 1024 * 1024,
  })
  const stream = await client.subscribe()
  // Serialize treasury checks so simultaneous creates cannot act on the same balance.
  let pending = Promise.resolve()
  const seen = new Set<string>()

  stream.on("data", (raw: unknown) => {
    const data = raw as SubscribeUpdate
    const detectedAtMs = Date.now()
    const txWrap = data.transaction
    if (!txWrap?.transaction) return
    const info = txWrap.transaction
    const sigBytes = info.signature
    if (!sigBytes) return
    const signature = bs58.encode(sigBytes)
    if (seen.has(signature)) return

    const rawTx = info.transaction
    const meta = info.meta
    if (!rawTx?.message) return

    const accountKeys = collectAccountKeys(rawTx.message, meta)
    const signer = accountKeys.findIndex((key) =>
      Buffer.from(key).equals(bwamWallet.toBuffer()),
    )
    if (meta?.err || signer < 0 || signer >= (rawTx.message.header?.numRequiredSignatures ?? 0))
      return
    const instructions = [
      ...(rawTx.message.instructions ?? []),
      ...(meta?.innerInstructions ?? []).flatMap((group) => group.instructions),
    ].map((ix) => ({
      programIdIndex: ix.programIdIndex,
      accounts: [...(ix.accounts ?? [])],
      data: ix.data ? Buffer.from(ix.data) : new Uint8Array(),
    }))

    const event = parseBwamCreateFromTx({
      signature,
      slot: Number(txWrap.slot ?? 0),
      transaction: {
        message: {
          accountKeys,
          instructions,
        },
      },
      meta: meta
        ? {
            preBalances: (meta.preBalances ?? []).map(Number),
            postBalances: (meta.postBalances ?? []).map(Number),
            fee: Number(meta.fee ?? 0),
            err: meta.err,
          }
        : null,
      pumpProgramId: PUMP_PROGRAM,
      bwamWallet,
    })

    if (!event) return
    seen.add(signature)
    if (seen.size > 50_000) {
      const first = seen.values().next().value
      if (first) seen.delete(first)
    }
    pending = pending
      .then(() => onCreate(event, detectedAtMs))
      .catch((error) => console.error("[detector] create failed", error))
  })

  stream.on("error", (err: unknown) => {
    console.error("[detector] stream error", err)
  })

  const request = {
    accounts: {},
    slots: {},
    transactions: {
      bwamCreates: {
        vote: false,
        failed: false,
        accountInclude: [bwamWallet.toBase58()],
        accountRequired: [PUMP_PROGRAM.toBase58()],
        accountExclude: [],
      },
    },
    transactionsStatus: {},
    entry: {},
    blocks: {},
    blocksMeta: {},
    accountsDataSlice: [],
    commitment: CommitmentLevel.PROCESSED,
  }

  await new Promise<void>((resolve, reject) => {
    stream.write(request, (err: Error | null | undefined) => {
      if (err) reject(err)
      else resolve()
    })
  })

  console.info(
    `[detector] subscribed BWAM=${bwamWallet.toBase58()} pump=${PUMP_PROGRAM.toBase58()}`,
  )

  return {
    close: () => {
      stream.end()
    },
  }
}

function collectAccountKeys(
  message: {
    accountKeys?: Uint8Array[]
    staticAccountKeys?: Uint8Array[]
  },
  meta:
    | {
        loadedWritableAddresses?: Uint8Array[]
        loadedReadonlyAddresses?: Uint8Array[]
      }
    | undefined,
): Uint8Array[] {
  const staticKeys = message.staticAccountKeys ?? message.accountKeys ?? []
  const loadedW = meta?.loadedWritableAddresses ?? []
  const loadedR = meta?.loadedReadonlyAddresses ?? []
  return [...staticKeys, ...loadedW, ...loadedR]
}
