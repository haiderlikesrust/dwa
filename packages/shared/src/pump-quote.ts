import { NATIVE_MINT } from "@solana/spl-token"
import type { PublicKey } from "@solana/web3.js"

/** SOL-quoted pump coins use wrapped SOL as the quote mint hint for math. */
export function defaultSolQuoteMint(): PublicKey {
  return NATIVE_MINT
}