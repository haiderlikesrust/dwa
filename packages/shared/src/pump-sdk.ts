import { createRequire } from "node:module"

// The SDK's ESM dependency imports BN from CommonJS Anchor, which fails on Node 22.
// Use the SDK's supported CommonJS entrypoint and preserve its public types.
const sdk: typeof import("@pump-fun/pump-sdk") = createRequire(import.meta.url)(
  "@pump-fun/pump-sdk",
)

export const {
  canonicalPumpPoolPda,
  canonicalPumpPoolPdaWithQuote,
  bondingCurvePda,
  PUMP_FEE_PROGRAM_ID,
  getPumpProgram,
  getPumpAmmProgram,
  feeSharingConfigPda,
  getBuyTokenAmountFromSolAmount,
  getSellSolAmountFromTokenAmount,
  OnlinePumpSdk,
  PUMP_SDK,
  PUMP_PROGRAM_ID,
} = sdk
export type OnlinePumpSdk = InstanceType<typeof OnlinePumpSdk>
