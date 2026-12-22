import { describe, it, expect } from "vitest"
import { PublicKey } from "@solana/web3.js"
import { TOKEN_PROGRAM_ID, TOKEN_2022_PROGRAM_ID, NATIVE_MINT } from "@solana/spl-token"
import BN from "bn.js"
import { PUMP_SDK } from "./pump-sdk.js"
import { mirrorSkipReason, parseBwamCreateFromTx } from "./pump-decode.js"
import { rewriteFeeShareholders } from "./fee-rewrite.js"

const user = PublicKey.unique(),
  mint = PublicKey.unique(),
  custom = PublicKey.unique()
const usdc = new PublicKey("EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v")
async function launch(
  quoteMint?: PublicKey,
  fee = 0,
  holderReward = false,
  mayhemMode = false,
) {
  const quoteTokenProgram = quoteMint?.equals(custom) ? TOKEN_2022_PROGRAM_ID : TOKEN_PROGRAM_ID
  const ix = await PUMP_SDK.createV2Instruction({
    mint,
    user,
    creator: user,
    name: "Test ✨",
    symbol: "TEST",
    uri: "ipfs://test",
    mayhemMode,
    holderReward,
    creatorFeeBps: new BN(fee),
    quoteMint,
    quoteTokenProgram,
  })
  const accountKeys = [ix.programId, ...ix.keys.map((k) => k.pubkey)].map((k) => k.toBytes())
  const accounts = ix.keys.map((_, i) => i + 1)
  return (data = ix.data, n = accounts.length, bwamWallet = user) =>
    parseBwamCreateFromTx({
      signature: "example",
      slot: 23,
      meta: null,
      pumpProgramId: ix.programId,
      bwamWallet,
      transaction: {
        message: {
          accountKeys,
          instructions: [{ programIdIndex: 0, accounts: accounts.slice(0, n), data }],
        },
      },
    })
}
describe("Pump SDK instruction compatibility", () => {
  it.each([30, 31, 75, 99, 100])(
    "preserves custom creator rate of %i bps together with holder rewards",
    async (fee) => {
      const event = (await launch(custom, fee, true))()!
      expect(event).toMatchObject({
        quoteMint: custom.toBase58(),
        quoteTokenProgram: TOKEN_2022_PROGRAM_ID.toBase58(),
        holderReward: true,
        creatorFeeBps: fee,
        isMayhemMode: false,
        cashback: false,
        uri: "ipfs://test",
        name: "Test ✨",
      })
      expect(mirrorSkipReason(event)).toBeNull()
    },
  )
  it("distinguishes standard quote mints", async () => {
    expect((await launch())()?.quoteMint).toBe(NATIVE_MINT.toBase58())
    expect((await launch(usdc, 75))()).toMatchObject({
      quoteMint: usdc.toBase58(),
      pair: "USDC",
      creatorFeeBps: 0,
    })
    expect((await launch(undefined, 30, true))()).toMatchObject({
      holderReward: true,
      pair: "SOL",
      creatorFeeBps: 0,
    })
  })
  it("excludes Mayhem before any other flag and excludes old cashback", async () => {
    const event = (await launch(undefined, 0, false, true))()!
    expect(mirrorSkipReason({ ...event, cashback: true })).toBe("mayhem_excluded")
    expect(mirrorSkipReason({ ...event, isMayhemMode: false, cashback: true })).toBe(
      "cashback_deprecated",
    )
  })
  it("rejects incomplete quote accounts, wrong wallet, bad flags and truncated fields", async () => {
    const parse = await launch(custom, 55)
    expect(parse(undefined, 18)).toBeNull()
    expect(parse(undefined, 19, mint)).toBeNull()
    const ix = await PUMP_SDK.createV2Instruction({
      mint,
      user,
      creator: user,
      name: "n",
      symbol: "s",
      uri: "u",
      mayhemMode: true,
    })
    expect(parse(ix.data.subarray(0, -10))?.isMayhemMode).toBe(true)
    expect(parse(ix.data.subarray(0, -3))).toBeNull()
    ix.data[ix.data.length - 11] = 2
    expect(parse(ix.data)).toBeNull()
  })
  it("merges the configured wallet's share with the treasury only", () => {
    const third = PublicKey.unique()
    expect(
      rewriteFeeShareholders({
        bwamWallet: user,
        treasuryWallet: custom,
        bwamShareholders: [
          { address: user, shareBps: 2100 },
          { address: custom, shareBps: 900 },
          { address: third, shareBps: 7000 },
        ],
      }),
    ).toEqual([
      { address: custom, shareBps: 3000 },
      { address: third, shareBps: 7000 },
    ])
  })
})
