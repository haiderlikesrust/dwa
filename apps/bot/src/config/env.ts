import { z } from "zod"
import {
  BWAM_WALLET,
  DEFAULT_MAX_DEV_BUY_SOL,
  DEFAULT_RETAINER_SOL,
  parseSellLadder,
} from "@echo/shared"
import { Keypair, PublicKey } from "@solana/web3.js"
import bs58 from "bs58"

function parseKeypair(secret: string): Keypair {
  const trimmed = secret.trim()
  if (!trimmed) throw new Error("BOT_WALLET_SECRET_KEY is required")
  if (trimmed.startsWith("[")) {
    const arr = JSON.parse(trimmed) as number[]
    return Keypair.fromSecretKey(Uint8Array.from(arr))
  }
  return Keypair.fromSecretKey(bs58.decode(trimmed))
}

const envSchema = z.object({
  BWAM_WALLET: z.string().default(BWAM_WALLET.toBase58()),
  BOT_WALLET_SECRET_KEY: z.string().min(1),
  TREASURY_WALLET: z.string().optional(),
  SOLANA_RPC_URL: z.string().url(),
  HELIUS_API_KEY: z.string().optional(),
  HELIUS_SENDER_URL: z
    .string()
    .url()
    .default("https://beta.helius-rpc.com/fast"),
  YELLOWSTONE_GRPC_ENDPOINT: z.string().min(1),
  YELLOWSTONE_GRPC_TOKEN: z.string().min(1),
  MAIN_COIN_MINT: z.string().optional(),
  CLAIM_CREATOR_FEES: z.enum(["true", "false"]).default("false"),
  TREASURY_RETAINER_SOL: z.coerce
    .number()
    .finite()
    .nonnegative()
    .default(DEFAULT_RETAINER_SOL),
  MAX_DEV_BUY_SOL: z.coerce
    .number()
    .finite()
    .nonnegative()
    .default(DEFAULT_MAX_DEV_BUY_SOL),
  DAILY_SPEND_CAP_SOL: z.coerce.number().finite().nonnegative().default(50),
  SLIPPAGE_BPS: z.coerce.number().int().min(0).max(10_000).default(1500),
  DRY_RUN: z
    .string()
    .optional()
    .transform((v) => v !== "false" && v !== "0"),
  KILL_SWITCH: z
    .string()
    .optional()
    .transform((v) => v === "true" || v === "1"),
  SENDER_TIP_LAMPORTS: z.coerce.number().default(1_000_000),
  PRIORITY_FEE_MICRO_LAMPORTS: z.coerce.number().default(500_000),
  SELL_LADDER: z.string().default("1.5:25,2:25,3:50"),
  DATABASE_URL: z.string().optional(),
})

export type BotConfig = ReturnType<typeof loadBotConfig>

export function loadBotConfig() {
  const parsed = envSchema.safeParse(process.env)
  if (!parsed.success) {
    console.error(parsed.error.flatten().fieldErrors)
    throw new Error("Invalid environment configuration")
  }
  const e = parsed.data
  const keypair = parseKeypair(e.BOT_WALLET_SECRET_KEY)
  const treasuryPubkey = e.TREASURY_WALLET
    ? new PublicKey(e.TREASURY_WALLET)
    : keypair.publicKey
  const mainCoinMint = e.MAIN_COIN_MINT ? new PublicKey(e.MAIN_COIN_MINT) : null

  return {
    bwamWallet: new PublicKey(e.BWAM_WALLET),
    keypair,
    treasuryWallet: treasuryPubkey,
    rpcUrl: e.SOLANA_RPC_URL,
    heliusApiKey: e.HELIUS_API_KEY ?? "",
    senderUrl: e.HELIUS_SENDER_URL,
    grpcEndpoint: e.YELLOWSTONE_GRPC_ENDPOINT,
    grpcToken: e.YELLOWSTONE_GRPC_TOKEN,
    mainCoinMint,
    claimCreatorFees: e.CLAIM_CREATOR_FEES === "true",
    retainerSol: e.TREASURY_RETAINER_SOL,
    maxDevBuySol: e.MAX_DEV_BUY_SOL,
    dailySpendCapSol: e.DAILY_SPEND_CAP_SOL,
    slippageBps: e.SLIPPAGE_BPS,
    dryRun: e.DRY_RUN ?? true,
    killSwitch: e.KILL_SWITCH ?? false,
    senderTipLamports: e.SENDER_TIP_LAMPORTS,
    priorityFeeMicroLamports: e.PRIORITY_FEE_MICRO_LAMPORTS,
    sellLadder: parseSellLadder(e.SELL_LADDER),
    databaseUrl: e.DATABASE_URL,
  }
}
