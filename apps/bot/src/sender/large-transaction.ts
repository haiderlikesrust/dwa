import {
  AccountRole,
  address,
  appendTransactionMessageInstructions,
  assertIsTransactionWithinSizeLimit,
  blockhash,
  compileTransaction,
  createKeyPairFromBytes,
  createSolanaRpc,
  createTransactionMessage,
  getBase64EncodedWireTransaction,
  getSignatureFromTransaction,
  pipe,
  setTransactionMessageConfig,
  setTransactionMessageFeePayer,
  setTransactionMessageLifetimeUsingBlockhash,
  signTransaction,
} from "@solana/kit"
import type {
  BlockhashWithExpiryBlockHeight,
  Keypair,
  PublicKey,
  TransactionInstruction,
} from "@solana/web3.js"

// web3.js 1.x can read v1 but cannot serialize it. Use Kit for the entire wire
// format. Resource limits live in the v1 header, and the priority fee is total.
export function compileLargeTransaction(
  payer: PublicKey,
  instructions: TransactionInstruction[],
  lifetime: BlockhashWithExpiryBlockHeight,
  units: number,
  microLamports: number,
) {
  const message = pipe(
    createTransactionMessage({ version: 1 }),
    (m) => setTransactionMessageFeePayer(address(payer.toBase58()), m),
    (m) =>
      setTransactionMessageLifetimeUsingBlockhash(
        {
          blockhash: blockhash(lifetime.blockhash),
          lastValidBlockHeight: BigInt(lifetime.lastValidBlockHeight),
        },
        m,
      ),
    (m) =>
      appendTransactionMessageInstructions(
        instructions.map((ix) => ({
          programAddress: address(ix.programId.toBase58()),
          data: new Uint8Array(ix.data),
          accounts: ix.keys.map((k) => ({
            address: address(k.pubkey.toBase58()),
            role: k.isSigner
              ? k.isWritable
                ? AccountRole.WRITABLE_SIGNER
                : AccountRole.READONLY_SIGNER
              : k.isWritable
                ? AccountRole.WRITABLE
                : AccountRole.READONLY,
          })),
        })),
        m,
      ),
    (m) =>
      setTransactionMessageConfig(
        {
          computeUnitLimit: units,
          loadedAccountsDataSizeLimit: 64 * 1024 * 1024,
          priorityFeeLamports: (BigInt(units) * BigInt(microLamports) + 999999n) / 1000000n,
        },
        m,
      ),
  )
  const tx = compileTransaction(message)
  assertIsTransactionWithinSizeLimit(tx)
  return tx
}

export async function prepareLargeTransaction(
  endpoint: string,
  signers: Keypair[],
  instructions: TransactionInstruction[],
  lifetime: BlockhashWithExpiryBlockHeight,
  units: number,
  microLamports: number,
) {
  const tx = compileLargeTransaction(
    signers[0]!.publicKey,
    instructions,
    lifetime,
    units,
    microLamports,
  )
  const keys = await Promise.all(signers.map((k) => createKeyPairFromBytes(k.secretKey)))
  const signed = await signTransaction(keys, tx)
  const wire = getBase64EncodedWireTransaction(signed)
  const simulation = await createSolanaRpc(endpoint)
    .simulateTransaction(wire, {
      encoding: "base64",
      commitment: "confirmed",
      sigVerify: true,
    })
    .send({ abortSignal: AbortSignal.timeout(10000) })
    .catch(() => {
      throw new Error("RPC could not simulate the v1 transaction")
    })
  if (simulation.value.err || (simulation.value.unitsConsumed ?? 0n) > BigInt(units))
    throw new Error("Large transaction simulation failed")
  return { signature: getSignatureFromTransaction(signed), wire: Buffer.from(wire, "base64") }
}
