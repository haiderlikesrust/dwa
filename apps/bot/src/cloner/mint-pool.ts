import { Keypair } from "@solana/web3.js"

const POOL_SIZE = 32

/**
 * Pre-generated mint signers to avoid Keypair.generate() on hot path.
 */
export function createMintPool(size = POOL_SIZE): {
  take: () => Keypair
  replenish: () => void
  size: () => number
} {
  const queue: Keypair[] = []
  for (let i = 0; i < size; i++) queue.push(Keypair.generate())

  function take(): Keypair {
    const mint = queue.shift()
    if (!mint) {
      replenishBehind()
      return Keypair.generate()
    }
    replenishBehind()
    return mint
  }

  function replenishBehind(): void {
    while (queue.length < size) queue.push(Keypair.generate())
  }

  return {
    take,
    replenish: replenishBehind,
    size: () => queue.length,
  }
}