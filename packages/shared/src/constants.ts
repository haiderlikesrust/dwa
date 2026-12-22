import { PublicKey } from "@solana/web3.js"

/** BWAM deployer wallet */
export const BWAM_WALLET = new PublicKey(
  "bwamJzztZsepfkteWRChggmXuiiCQvpLqPietdNfSXa",
)

export const LAMPORTS_PER_SOL = 1_000_000_000

/** Max dev buy per clone (plan cap) */
export const DEFAULT_MAX_DEV_BUY_SOL = 8

export const DEFAULT_RETAINER_SOL = 0.5

/** Pump program — from official SDK */
export { PUMP_PROGRAM_ID as PUMP_PROGRAM } from "./pump-sdk.js"

export const BRAND = {
  name: "ECHO",
  tagline: "Mirror the deploy. Fuel the coin.",
  description:
    "Real-time pump.fun clone deployer: copies metadata, mirrors fee splits, sells in chips, burns profits into the main coin.",
} as const

/** Helius Sender tip accounts (rotate for load spread) */
export const HELIUS_SENDER_TIP_ACCOUNTS = [
  "4ACfpUFoaSD9bfPdeu6DBt89gB6ENTeHBXCAi87NhDEE",
  "D2L6yPZ2FmmmTKPgzaMKdhu6EWZcTpLy1Vhx8uvZe7NZ",
] as const