import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { getAssociatedTokenAddressSync, TOKEN_PROGRAM_ID } from "@solana/spl-token";
import { SupabaseClient } from "@supabase/supabase-js";
import { anchorDiscriminator } from "../lib/discriminator.js";
import { acquireLock, releaseLock } from "../lib/idempotency.js";
import { dispatchNotification } from "./notifier.js";
import { getProgramId } from "../lib/clients.js";

/**
 * Polls due active recurring payment schedules and submits permissionless
 * `execute_scheduled_payment` cranks with strict Postgres idempotency keys.
 */
export async function runPaymentExecutor(
  supabase: SupabaseClient,
  connection: Connection,
  feePayer: Keypair
): Promise<void> {
  const nowIso = new Date().toISOString();
  const programId = getProgramId();

  const { data: dueSchedules, error } = await supabase
    .from("payment_schedules")
    .select("*")
    .eq("status", "active")
    .lte("next_execution_at", nowIso);

  if (error || !dueSchedules?.length) return;

  for (const sched of dueSchedules) {
    const idempotencyKey = `${sched.schedule_pda}:${sched.total_executions}`;
    const lockKey = `payment:exec:${idempotencyKey}`;

    if (!(await acquireLock(supabase, lockKey, 60))) continue;

    try {
      // Idempotency guard: if execution row already exists and isn't failed, skip
      const { data: existing } = await supabase
        .from("payment_executions")
        .select("id, status, attempt_count")
        .eq("idempotency_key", idempotencyKey)
        .maybeSingle();

      if (existing && (existing.status === "confirmed" || existing.status === "finalized" || existing.status === "pending")) {
        continue;
      }

      const schedulePubkey = new PublicKey(sched.schedule_pda);
      const vaultPubkey = new PublicKey(sched.vault_pda);
      const mintPubkey = new PublicKey(sched.token_mint);
      const recipientPubkey = new PublicKey(sched.recipient_wallet);
      const recipientAta = getAssociatedTokenAddressSync(mintPubkey, recipientPubkey);

      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: feePayer.publicKey, isSigner: true, isWritable: false },
          { pubkey: schedulePubkey, isSigner: false, isWritable: true },
          { pubkey: vaultPubkey, isSigner: false, isWritable: true },
          { pubkey: recipientAta, isSigner: false, isWritable: true },
          { pubkey: TOKEN_PROGRAM_ID, isSigner: false, isWritable: false },
        ],
        data: anchorDiscriminator("execute_scheduled_payment"),
      });

      const tx = new Transaction().add(ix);
      const sig = await connection.sendTransaction(tx, [feePayer]);

      // Record pending execution immediately
      await supabase.from("payment_executions").upsert(
        {
          schedule_id: sched.id,
          idempotency_key: idempotencyKey,
          execution_index: sched.total_executions,
          recipient_wallet: sched.recipient_wallet,
          amount_raw: sched.amount_raw,
          token_symbol: sched.token_symbol,
          tx_signature: sig,
          status: "pending",
          attempt_count: existing ? existing.attempt_count + 1 : 1,
          executed_at: nowIso,
        },
        { onConflict: "idempotency_key" }
      );
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      console.error(`[payment] execution failed for ${sched.schedule_pda}:`, message);

      await supabase.from("payment_executions").upsert(
        {
          schedule_id: sched.id,
          idempotency_key: idempotencyKey,
          execution_index: sched.total_executions,
          recipient_wallet: sched.recipient_wallet,
          amount_raw: sched.amount_raw,
          token_symbol: sched.token_symbol,
          status: "failed",
          error_message: message.slice(0, 300),
          executed_at: nowIso,
        },
        { onConflict: "idempotency_key" }
      );

      await dispatchNotification(supabase, {
        recipientWallet: sched.owner_wallet,
        category: "payment_failed",
        title: `Recurring Payment Failed: ${sched.payment_name}`,
        body: `Scheduled transfer to ${sched.recipient_name} could not execute (${message.slice(
          0,
          120
        )}). Verify your payment vault balance.`,
        actionUrl: "/payments",
      });
    } finally {
      await releaseLock(supabase, lockKey);
    }
  }
}
