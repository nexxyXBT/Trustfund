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

describe("Trust Fund — Recurring Payments Smart Contract Suite", () => {
  const provider = anchor.AnchorProvider.env();
  anchor.setProvider(provider);
  const program = anchor.workspace.TrustFund as Program;

  const owner = provider.wallet as anchor.Wallet;
  const recipient = Keypair.generate();
  const keeper = Keypair.generate();
  const attacker = Keypair.generate();

  const scheduleId = new anchor.BN(1001);
  let mint: PublicKey;
  let ownerAta: PublicKey;
  let recipientAta: PublicKey;
  let attackerAta: PublicKey;
  let schedulePda: PublicKey;
  let vaultAta: PublicKey;

  before(async () => {
    for (const kp of [recipient, keeper, attacker]) {
      const sig = await provider.connection.requestAirdrop(
        kp.publicKey,
        2 * anchor.web3.LAMPORTS_PER_SOL
      );
      await provider.connection.confirmTransaction(sig);
    }

    mint = await createMint(provider.connection, owner.payer, owner.publicKey, null, 6);

    ownerAta = (
      await getOrCreateAssociatedTokenAccount(provider.connection, owner.payer, mint, owner.publicKey)
    ).address;
    recipientAta = (
      await getOrCreateAssociatedTokenAccount(provider.connection, owner.payer, mint, recipient.publicKey)
    ).address;
    attackerAta = (
      await getOrCreateAssociatedTokenAccount(provider.connection, owner.payer, mint, attacker.publicKey)
    ).address;

    await mintTo(provider.connection, owner.payer, mint, ownerAta, owner.payer, 500_000_000);

    [schedulePda] = PublicKey.findProgramAddressSync(
      [Buffer.from("payment_schedule"), owner.publicKey.toBuffer(), scheduleId.toArrayLike(Buffer, "le", 8)],
      program.programId
    );
    vaultAta = getAssociatedTokenAddressSync(mint, schedulePda, true);
  });

  it("creates and funds a recurring USDC payment schedule", async () => {
    const nowSec = Math.floor(Date.now() / 1000) - 5; // immediately due for first test execution
    await program.methods
      .createPaymentSchedule(
        scheduleId,
        new anchor.BN(50_000_000), // 50 USDC
        new anchor.BN(60),         // 60s interval for test
        new anchor.BN(nowSec),
        new anchor.BN(0)           // no end date
      )
      .accounts({
        owner: owner.publicKey,
        recipient: recipient.publicKey,
        mint,
        schedule: schedulePda,
        vault: vaultAta,
        tokenProgram: TOKEN_PROGRAM_ID,
        associatedTokenProgram: ASSOCIATED_TOKEN_PROGRAM_ID,
        systemProgram: SystemProgram.programId,
      })
      .rpc();

    await program.methods
      .fundPaymentVault(new anchor.BN(150_000_000)) // 150 USDC (3 payments)
      .accounts({
        owner: owner.publicKey,
        schedule: schedulePda,
        ownerTokenAccount: ownerAta,
        vault: vaultAta,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const vaultAcc = await getAccount(provider.connection, vaultAta);
    expect(Number(vaultAcc.amount)).to.equal(150_000_000);
  });

  it("blocks keeper from redirecting funds to an unauthorized wallet", async () => {
    let blocked = false;
    try {
      await program.methods
        .executeScheduledPayment()
        .accounts({
          caller: keeper.publicKey,
          schedule: schedulePda,
          vault: vaultAta,
          recipientTokenAccount: attackerAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([keeper])
        .rpc();
    } catch {
      blocked = true;
    }
    expect(blocked).to.equal(true);
  });

  it("executes due payment via keeper and blocks immediate replay", async () => {
    await program.methods
      .executeScheduledPayment()
      .accounts({
        caller: keeper.publicKey,
        schedule: schedulePda,
        vault: vaultAta,
        recipientTokenAccount: recipientAta,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .signers([keeper])
      .rpc();

    const recipientAcc = await getAccount(provider.connection, recipientAta);
    expect(Number(recipientAcc.amount)).to.equal(50_000_000);

    // Second immediate call must fail with PaymentNotDue (replay protection)
    let replayed = false;
    try {
      await program.methods
        .executeScheduledPayment()
        .accounts({
          caller: keeper.publicKey,
          schedule: schedulePda,
          vault: vaultAta,
          recipientTokenAccount: recipientAta,
          tokenProgram: TOKEN_PROGRAM_ID,
        })
        .signers([keeper])
        .rpc();
    } catch {
      replayed = true;
    }
    expect(replayed).to.equal(true);
  });

  it("allows owner to pause, cancel, and withdraw remaining unused funds", async () => {
    await program.methods
      .pausePaymentSchedule()
      .accounts({ owner: owner.publicKey, schedule: schedulePda })
      .rpc();

    await program.methods
      .cancelPaymentSchedule()
      .accounts({ owner: owner.publicKey, schedule: schedulePda })
      .rpc();

    await program.methods
      .withdrawUnusedFunds(new anchor.BN(100_000_000))
      .accounts({
        owner: owner.publicKey,
        schedule: schedulePda,
        vault: vaultAta,
        ownerTokenAccount: ownerAta,
        tokenProgram: TOKEN_PROGRAM_ID,
      })
      .rpc();

    const vaultAcc = await getAccount(provider.connection, vaultAta);
    expect(Number(vaultAcc.amount)).to.equal(0);
  });
});
