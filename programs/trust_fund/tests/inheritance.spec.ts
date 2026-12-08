import * as anchor from "@coral-xyz/anchor";
import { Program } from "@coral-xyz/anchor";
import {
  createMint,
  getOrCreateAssociatedTokenAccount,
  mintTo,
  getAccount,
  getAssociatedTokenAddressSync,
  TOKEN_PROGRAM_ID,
  ASSOCIATED_TOKEN_PROGRAM_ID,
} from "@solana/spl-token";
import { Keypair, PublicKey, SystemProgram } from "@solana/web3.js";
import { expect } from "chai";

describe("Trust Fund — Inheritance Smart Contract Suite", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.TrustFund as Program;

  const owner = provider.wallet as anchor.Wallet;
  const beneficiaryA = Keypair.generate();
  const beneficiaryB = Keypair.generate();
  const attacker = Keypair.generate();

  let mint: PublicKey;
  let ownerAta: PublicKey;
  let beneficiaryAAta: PublicKey;
  let beneficiaryBAta: PublicKey;
  let planPda: PublicKey;
  let vaultAta: PublicKey;
  let beneficiaryAPda: PublicKey;
  let beneficiaryBPda: PublicKey;

  before(async () => {
    // Fund test accounts
    for (const kp of [beneficiaryA, beneficiaryB, attacker]) {
      const sig = await provider.connection.requestAirdrop(
        kp.publicKey,
        2 * anchor.web3.LAMPORTS_PER_SOL
      );
      await provider.connection.confirmTransaction(sig);
    }

    // Create mock 6-decimal USDC mint
    mint = await createMint(
      provider.connection,
      owner.payer,
      owner.publicKey,
      null,
      6
    );

    ownerAta = (
      await getOrCreateAssociatedTokenAccount(
        provider.connection,
        owner.payer,
        mint,
        owner.publicKey
      )
    ).address;

    beneficiaryAAta = (
      await getOrCreateAssociatedTokenAccount(
        provider.connection,
        owner.payer,
        mint,
        beneficiaryA.publicKey
      )
    ).address;

    beneficiaryBAta = (
      await getOrCreateAssociatedTokenAccount(
        provider.connection,
        owner.payer,
        mint,
        beneficiaryB.publicKey
      )
    ).address;

    // Mint 10,000 USDC to owner
    await mintTo(
      provider.connection,
      owner.payer,
      mint,
      ownerAta,
      owner.payer,
      10_000_000_000
    );

    [planPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("inheritance_plan"), owner.publicKey.toBuffer(), mint.toBuffer()],
      program.programId
    );
    vaultAta = getAssociatedTokenAddressSync(mint, planPda, true);

    [beneficiaryAPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("beneficiary"), planPda.toBuffer(), beneficiaryA.publicKey.toBuffer()],
      program.programId
    );
    [beneficiaryBPda] = PublicKey.findProgramAddressSync(
      [Buffer.from("beneficiary"), planPda.toBuffer(), beneficiaryB.publicKey.toBuffer()],
      program.programId
    );
  });

  it("initializes an inheritance vault with valid check-in and grace intervals", async () => {
    await program.methods
      .initializeInheritance(new anchor.BN(60), new anchor.BN(60))
      .accounts({
        owner: owner.publicKey,
        mint,
        plan: planPda,
        vault: vaultAta,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const plan = await (program.account as any).inheritancePlan.fetch(planPda);
    expect(plan.owner.toBase58()).to.equal(owner.publicKey.toBase58());
    expect(plan.totalAllocationBps).to.equal(0);
  });

  it("adds beneficiaries and rejects allocations exceeding 100%", async () => {
    // Beneficiary A: 60% (6000 bps)
    await program.methods
      .addBeneficiary(beneficiaryA.publicKey, 6000)
      .accounts({
        owner: owner.publicKey,
        plan: planPda,
        beneficiaryRecord: beneficiaryAPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    // Reject Beneficiary B with 50% (total 110% > 100%)
    let failed = false;
    try {
      await program.methods
        .addBeneficiary(beneficiaryB.publicKey, 5000)
        .accounts({
          owner: owner.publicKey,
          plan: planPda,
          beneficiaryRecord: beneficiaryBPda,
          systemProgram: SystemProgram.programId,
        })
        .rpc();
    } catch {
      failed = true;
    }
    expect(failed).to.equal(true);

    // Accept Beneficiary B with 40% (total 100%)
    await program.methods
      .addBeneficiary(beneficiaryB.publicKey, 4000)
      .accounts({
        owner: owner.publicKey,
        plan: planPda,
        beneficiaryRecord: beneficiaryBPda,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    const plan = await (program.account as any).inheritancePlan.fetch(planPda);
    expect(plan.totalAllocationBps).to.equal(10000);
    expect(plan.beneficiaryCount).to.equal(2);
  });

  it("deposits USDC into the PDA vault and blocks unauthorized withdrawals", async () => {
    await program.methods
      .depositInheritance(new anchor.BN(10_000_000_000))
      .accounts({
        owner: owner.publicKey,
        plan: planPda,
        ownerTokenAccount: ownerAta,
        vault: vaultAta,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const vaultAcc = await getAccount(provider.connection, vaultAta);
    expect(Number(vaultAcc.amount)).to.equal(10_000_000_000);

    // Attacker attempts unauthorized withdrawal
    let blocked = false;
    try {
      await program.methods
        .withdrawInheritance(new anchor.BN(1_000_000))
        .accounts({
          owner: attacker.publicKey,
          plan: planPda,
          vault: vaultAta,
          ownerTokenAccount: beneficiaryAAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([attacker])
        .rpc();
    } catch {
      blocked = true;
    }
    expect(blocked).to.equal(true);
  });

  it("blocks early inactivity verification before check-in deadline", async () => {
    let blocked = false;
    try {
      await program.methods
        .beginInactivityVerification()
        .accounts({
          caller: attacker.publicKey,
          plan: planPda,
        })
        .signers([attacker])
        .rpc();
    } catch {
      blocked = true;
    }
    expect(blocked).to.equal(true);
  });

  it("allows owner pause, resume, partial withdraw, and check-in", async () => {
    await program.methods
      .pauseInheritance(true)
      .accounts({ owner: owner.publicKey, plan: planPda })
      .rpc();

    await program.methods
      .withdrawInheritance(new anchor.BN(2_000_000_000))
      .accounts({
        owner: owner.publicKey,
        plan: planPda,
        vault: vaultAta,
        ownerTokenAccount: ownerAta,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const vaultAcc = await getAccount(provider.connection, vaultAta);
    expect(Number(vaultAcc.amount)).to.equal(8_000_000_000);

    await program.methods
      .pauseInheritance(false)
      .accounts({ owner: owner.publicKey, plan: planPda })
      .rpc();

    await program.methods
      .ownerCheckIn()
      .accounts({ owner: owner.publicKey, plan: planPda })
      .rpc();
  });
});
