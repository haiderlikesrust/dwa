import type { PublicKey } from "@solana/web3.js"

export type DeployStatus =
  | "detected"
  | "cloning"
  | "cloned"
  | "fee_mirror_pending"
  | "fee_mirrored"
  | "dry_run"
  | "failed"
  | "skipped"

export interface BwamCreateEvent {
  signature: string
  slot: number
  mint: string
  name: string
  symbol: string
  uri: string
  creator: string
  isMayhemMode: boolean
  isCreateV2: boolean
  devBuyLamports: number
  holderReward: boolean
  cashback: boolean
  creatorFeeBps: number
  pair: "SOL" | "USDC" | "custom"
  quoteMint: string
  quoteTokenProgram: string
}

export interface CloneDeployRecord {
  id?: string
  bwamSignature: string
  bwamMint: string
  ourMint: string | null
  ourSignature: string | null
  name: string
  symbol: string
  uri: string
  devBuyLamports: number
  slotDelta: number | null
  detectToSendMs: number | null
  status: DeployStatus
  error: string | null
  createdAt?: string
  event?: BwamCreateEvent
}

export interface FeeShareholder {
  address: PublicKey
  shareBps: number
}

export interface SellLadderStep {
  /** Multiple of cost basis (e.g. 1.5 = 50% profit) */
  multiple: number
  /** Percent of remaining position to sell */
  sellPercent: number
}

export interface PositionRecord {
  id?: string
  mint: string
  bondingCurve: string
  tokenAmount: string
  costBasisLamports: string
  remainingPercent: number
  ladderStepIndex: number
  isComplete: boolean
  realizedProfitLamports: string
}

export interface TreasurySnapshot {
  balanceLamports: string
  retainerLamports: string
  availableForDevBuyLamports: string
  dailySpentLamports: string
  recordedAt: string
}
