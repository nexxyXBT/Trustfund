import { PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { TRUST_FUND_PROGRAM_ID } from "@/config/solana";

export function deriveInheritancePlanPda(
  owner: PublicKey,
  mint: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("inheritance_plan"), owner.toBuffer(), mint.toBuffer()],
    TRUST_FUND_PROGRAM_ID
  );
}

export function deriveInheritanceVaultAta(
  planPda: PublicKey,
  mint: PublicKey
): PublicKey {
  return getAssociatedTokenAddressSync(mint, planPda, true);
}

export function deriveBeneficiaryPda(
  planPda: PublicKey,
  beneficiaryWallet: PublicKey
): [PublicKey, number] {
  return PublicKey.findProgramAddressSync(
    [Buffer.from("beneficiary"), planPda.toBuffer(), beneficiaryWallet.toBuffer()],
    TRUST_FUND_PROGRAM_ID
  );
}

export function derivePaymentSchedulePda(
  owner: PublicKey,
  scheduleId: bigint
): [PublicKey, number] {
  const idBuf = Buffer.alloc(8);
  idBuf.writeBigUInt64LE(scheduleId, 0);
  return PublicKey.findProgramAddressSync(
    [Buffer.from("payment_schedule"), owner.toBuffer(), idBuf],
    TRUST_FUND_PROGRAM_ID
  );
}

export function derivePaymentVaultAta(
  schedulePda: PublicKey,
  mint: PublicKey
): PublicKey {
  return getAssociatedTokenAddressSync(mint, schedulePda, true);
}
