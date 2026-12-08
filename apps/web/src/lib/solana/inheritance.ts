import { Connection, PublicKey, Transaction } from "@solana/web3.js";
import { TRUST_FUND_PROGRAM_ID } from "@/config/solana";
import { deriveInheritancePlanPda, deriveInheritanceVaultAta } from "./pda";

export type OnChainInheritanceStatus =
  | "active"
  | "paused"
  | "pending_verification"
  | "claimable"
  | "completed";

export interface OnChainInheritancePlan {
  planPda: string;
  vaultPda: string;
  owner: string;
  mint: string;
  checkInInterval: number;
  gracePeriod: number;
  lastCheckIn: number;
  verificationStartedAt: number;
  status: OnChainInheritanceStatus;
  totalAllocationBps: number;
  beneficiaryCount: number;
  claimedCount: number;
  snapshotVaultBalance: bigint;
  totalClaimedAmount: bigint;
  liveVaultBalanceRaw: bigint;
}

const STATUS_MAP: OnChainInheritanceStatus[] = [
  "active",
  "paused",
  "pending_verification",
  "claimable",
  "completed",
];

/**
 * Decodes an on-chain InheritancePlan PDA directly from Solana RPC bytes.
 * Layout matches `programs/trust_fund/src/state/inheritance.rs`.
 */
export async function fetchOnChainInheritancePlan(
  connection: Connection,
  owner: PublicKey,
  mint: PublicKey
): Promise<OnChainInheritancePlan | null> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const vaultAta = deriveInheritanceVaultAta(planPda, mint);

  const [accountInfo, vaultBalance] = await Promise.all([
    connection.getAccountInfo(planPda, "confirmed"),
    connection.getTokenAccountBalance(vaultAta, "confirmed").catch(() => null),
  ]);

  if (!accountInfo || !accountInfo.owner.equals(TRUST_FUND_PROGRAM_ID)) {
    return null;
  }

  const data = accountInfo.data;
  if (data.length < 158) return null;

  let offset = 8; // skip Anchor 8-byte discriminator
  const ownerPubkey = new PublicKey(data.subarray(offset, offset + 32));
  offset += 32;
  const mintPubkey = new PublicKey(data.subarray(offset, offset + 32));
  offset += 32;
  const vaultPubkey = new PublicKey(data.subarray(offset, offset + 32));
  offset += 32;

  const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
  const checkInInterval = Number(view.getBigInt64(offset, true));
  offset += 8;
  const gracePeriod = Number(view.getBigInt64(offset, true));
  offset += 8;
  const lastCheckIn = Number(view.getBigInt64(offset, true));
  offset += 8;
  const verificationStartedAt = Number(view.getBigInt64(offset, true));
  offset += 8;

  const statusIndex = view.getUint8(offset);
  offset += 1;
  const totalAllocationBps = view.getUint16(offset, true);
  offset += 2;
  const beneficiaryCount = view.getUint8(offset);
  offset += 1;
  const claimedCount = view.getUint8(offset);
  offset += 1;
  const snapshotVaultBalance = view.getBigUint64(offset, true);
  offset += 8;
  const totalClaimedAmount = view.getBigUint64(offset, true);

  return {
    planPda: planPda.toBase58(),
    vaultPda: vaultPubkey.toBase58(),
    owner: ownerPubkey.toBase58(),
    mint: mintPubkey.toBase58(),
    checkInInterval,
    gracePeriod,
    lastCheckIn,
    verificationStartedAt,
    status: STATUS_MAP[statusIndex] ?? "active",
    totalAllocationBps,
    beneficiaryCount,
    claimedCount,
    snapshotVaultBalance,
    totalClaimedAmount,
    liveVaultBalanceRaw: BigInt(vaultBalance?.value.amount ?? "0"),
  };
}

/**
 * Simulates a transaction before requesting wallet signature to surface clear errors.
 */
export async function simulateBeforeSign(
  connection: Connection,
  tx: Transaction,
  feePayer: PublicKey
): Promise<{ ok: boolean; error?: string }> {
  try {
    const { blockhash } = await connection.getLatestBlockhash("confirmed");
    tx.recentBlockhash = blockhash;
    tx.feePayer = feePayer;
    const sim = await connection.simulateTransaction(tx);
    if (sim.value.err) {
      return {
        ok: false,
        error: `Simulation failed: ${JSON.stringify(sim.value.err)}`,
      };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : "Transaction simulation error",
    };
  }
}
