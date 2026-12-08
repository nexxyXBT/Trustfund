import {
  PublicKey,
  SystemProgram,
  Transaction,
  TransactionInstruction,
} from "@solana/web3.js";
import {
  ASSOCIATED_TOKEN_PROGRAM_ID,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { TRUST_FUND_PROGRAM_ID } from "@/config/solana";
import {
  deriveBeneficiaryPda,
  deriveInheritancePlanPda,
  deriveInheritanceVaultAta,
  derivePaymentSchedulePda,
  derivePaymentVaultAta,
} from "./pda";

/**
 * Computes Anchor's 8-byte instruction discriminator in browser/edge WebCrypto.
 */
async function anchorDiscriminator(ixName: string): Promise<Uint8Array> {
  const encoded = new TextEncoder().encode(`global:${ixName}`);
  const hash = await crypto.subtle.digest("SHA-256", encoded);
  return new Uint8Array(hash).slice(0, 8);
}

function concatBytes(...chunks: Uint8Array[]): Buffer {
  const total = chunks.reduce((acc, c) => acc + c.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const c of chunks) {
    out.set(c, offset);
    offset += c.length;
  }
  return Buffer.from(out);
}

function u64LE(v: bigint): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigUint64(0, v, true);
  return new Uint8Array(buf);
}

function i64LE(v: bigint): Uint8Array {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setBigInt64(0, v, true);
  return new Uint8Array(buf);
}

function u16LE(v: number): Uint8Array {
  const buf = new ArrayBuffer(2);
  new DataView(buf).setUint16(0, v, true);
  return new Uint8Array(buf);
}

// ---------------- INHERITANCE TX BUILDERS ----------------

export async function buildInitializeInheritanceTx(
  owner: PublicKey,
  mint: PublicKey,
  checkInIntervalSec: number,
  gracePeriodSec: number
): Promise<{ tx: Transaction; planPda: PublicKey; vaultAta: PublicKey }> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const vaultAta = deriveInheritanceVaultAta(planPda, mint);
  const disc = await anchorDiscriminator("initialize_inheritance");

  const ix = new TransactionInstruction({
    programId: TRUST_FUND_PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: mint, isSigner: false, isWritable: false },
      { pubkey: planPda, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: concatBytes(disc, i64LE(BigInt(checkInIntervalSec)), i64LE(BigInt(gracePeriodSec))),
  });

  return { tx: new Transaction().add(ix), planPda, vaultAta };
}

export async function buildOwnerCheckInTx(
  owner: PublicKey,
  mint: PublicKey
): Promise<Transaction> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const disc = await anchorDiscriminator("owner_check_in");

  return new Transaction().add(
    new TransactionInstruction({
      programId: TRUST_FUND_PROGRAM_ID,
      keys: [
        { pubkey: owner, isSigner: true, isWritable: false },
        { pubkey: planPda, isSigner: false, isWritable: true },
      ],
      data: Buffer.from(disc),
    })
  );
}

export async function buildDepositInheritanceTx(
  owner: PublicKey,
  mint: PublicKey,
  amountRaw: bigint
): Promise<Transaction> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const vaultAta = deriveInheritanceVaultAta(planPda, mint);
  const ownerAta = getAssociatedTokenAddressSync(mint, owner);
  const disc = await anchorDiscriminator("deposit_inheritance");

  return new Transaction().add(
    new TransactionInstruction({
      programId: TRUST_FUND_PROGRAM_ID,
      keys: [
        { pubkey: owner, isSigner: true, isWritable: true },
        { pubkey: planPda, isSigner: false, isWritable: true },
        { pubkey: ownerAta, isSigner: false, isWritable: true },
        { pubkey: vaultAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: concatBytes(disc, u64LE(amountRaw)),
    })
  );
}

export async function buildWithdrawInheritanceTx(
  owner: PublicKey,
  mint: PublicKey,
  amountRaw: bigint
): Promise<Transaction> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const vaultAta = deriveInheritanceVaultAta(planPda, mint);
  const ownerAta = getAssociatedTokenAddressSync(mint, owner);
  const disc = await anchorDiscriminator("withdraw_inheritance");

  return new Transaction().add(
    new TransactionInstruction({
      programId: TRUST_FUND_PROGRAM_ID,
      keys: [
        { pubkey: owner, isSigner: true, isWritable: true },
        { pubkey: planPda, isSigner: false, isWritable: true },
        { pubkey: vaultAta, isSigner: false, isWritable: true },
        { pubkey: ownerAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: concatBytes(disc, u64LE(amountRaw)),
    })
  );
}

export async function buildPauseInheritanceTx(
  owner: PublicKey,
  mint: PublicKey,
  paused: boolean
): Promise<Transaction> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const disc = await anchorDiscriminator("pause_inheritance");

  return new Transaction().add(
    new TransactionInstruction({
      programId: TRUST_FUND_PROGRAM_ID,
      keys: [
        { pubkey: owner, isSigner: true, isWritable: false },
        { pubkey: planPda, isSigner: false, isWritable: true },
      ],
      data: concatBytes(disc, new Uint8Array([paused ? 1 : 0])),
    })
  );
}

export async function buildAddBeneficiaryTx(
  owner: PublicKey,
  mint: PublicKey,
  beneficiaryWallet: PublicKey,
  allocationBps: number
): Promise<{ tx: Transaction; beneficiaryPda: PublicKey }> {
  const [planPda] = deriveInheritancePlanPda(owner, mint);
  const [beneficiaryPda] = deriveBeneficiaryPda(planPda, beneficiaryWallet);
  const disc = await anchorDiscriminator("add_beneficiary");

  const ix = new TransactionInstruction({
    programId: TRUST_FUND_PROGRAM_ID,
    keys: [
      { pubkey: owner, isSigner: true, isWritable: true },
      { pubkey: planPda, isSigner: false, isWritable: true },
      { pubkey: beneficiaryPda, isSigner: false, isWritable: true },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: concatBytes(disc, beneficiaryWallet.toBytes(), u16LE(allocationBps)),
  });

  return { tx: new Transaction().add(ix), beneficiaryPda };
}

// ---------------- RECURRING PAYMENT TX BUILDERS ----------------

export async function buildCreatePaymentScheduleTx(params: {
  owner: PublicKey;
  recipient: PublicKey;
  mint: PublicKey;
  scheduleId: bigint;
  amountRaw: bigint;
  intervalSeconds: number;
  firstPaymentTs: number;
  endTs: number;
}): Promise<{ tx: Transaction; schedulePda: PublicKey; vaultAta: PublicKey }> {
  const [schedulePda] = derivePaymentSchedulePda(params.owner, params.scheduleId);
  const vaultAta = derivePaymentVaultAta(schedulePda, params.mint);
  const disc = await anchorDiscriminator("create_payment_schedule");

  const ix = new TransactionInstruction({
    programId: TRUST_FUND_PROGRAM_ID,
    keys: [
      { pubkey: params.owner, isSigner: true, isWritable: true },
      { pubkey: params.recipient, isSigner: false, isWritable: false },
      { pubkey: params.mint, isSigner: false, isWritable: false },
      { pubkey: schedulePda, isSigner: false, isWritable: true },
      { pubkey: vaultAta, isSigner: false, isWritable: true },
      { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: ASSOCIATED_TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      { pubkey: SystemProgram.programId, isSigner: false, isWritable: false },
    ],
    data: concatBytes(
      disc,
      u64LE(params.scheduleId),
      u64LE(params.amountRaw),
      i64LE(BigInt(params.intervalSeconds)),
      i64LE(BigInt(params.firstPaymentTs)),
      i64LE(BigInt(params.endTs))
    ),
  });

  return { tx: new Transaction().add(ix), schedulePda, vaultAta };
}

export async function buildFundPaymentVaultTx(
  owner: PublicKey,
  mint: PublicKey,
  scheduleId: bigint,
  amountRaw: bigint
): Promise<Transaction> {
  const [schedulePda] = derivePaymentSchedulePda(owner, scheduleId);
  const vaultAta = derivePaymentVaultAta(schedulePda, mint);
  const ownerAta = getAssociatedTokenAddressSync(mint, owner);
  const disc = await anchorDiscriminator("fund_payment_vault");

  return new Transaction().add(
    new TransactionInstruction({
      programId: TRUST_FUND_PROGRAM_ID,
      keys: [
        { pubkey: owner, isSigner: true, isWritable: true },
        { pubkey: schedulePda, isSigner: false, isWritable: true },
        { pubkey: ownerAta, isSigner: false, isWritable: true },
        { pubkey: vaultAta, isSigner: false, isWritable: true },
        { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
      ],
      data: concatBytes(disc, u64LE(amountRaw)),
    })
  );
}

export async function buildScheduleLifecycleTx(
  owner: PublicKey,
  scheduleId: bigint,
  action: "pause_payment_schedule" | "resume_payment_schedule" | "cancel_payment_schedule"
): Promise<Transaction> {
  const [schedulePda] = derivePaymentSchedulePda(owner, scheduleId);
  const disc = await anchorDiscriminator(action);

  return new Transaction().add(
    new TransactionInstruction({
      programId: TRUST_FUND_PROGRAM_ID,
      keys: [
        { pubkey: owner, isSigner: true, isWritable: false },
        { pubkey: schedulePda, isSigner: false, isWritable: true },
      ],
      data: Buffer.from(disc),
    })
  );
}
