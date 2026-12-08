import { Connection, Keypair, PublicKey, Transaction, TransactionInstruction } from "@solana/web3.js";
import { SupabaseClient } from "@supabase/supabase-js";
import { anchorDiscriminator } from "../lib/discriminator.js";
import { acquireLock, releaseLock } from "../lib/idempotency.js";
import { dispatchNotification } from "./notifier.js";
import { getProgramId } from "../lib/clients.js";

/**
 * 1. Sends check-in reminders 48h before deadline.
 * 2. Cranks `begin_inactivity_verification` once deadline passes.
 * 3. Cranks `finalize_claim_eligibility` once grace period elapses and notifies beneficiaries.
 */
export async function runInheritanceMonitor(
  supabase: SupabaseClient,
  connection: Connection,
  feePayer: Keypair
): Promise<void> {
  const nowIso = new Date().toISOString();
  const soonIso = new Date(Date.now() + 48 * 3600 * 1000).toISOString();
  const programId = getProgramId();

  // A. Send reminders for plans approaching deadline within 48 hours
  const { data: upcoming } = await supabase
    .from("inheritance_plans")
    .select("*")
    .eq("status", "active")
    .lte("next_check_in_deadline", soonIso)
    .gt("next_check_in_deadline", nowIso);

  for (const plan of upcoming ?? []) {
    const lastRem = plan.last_reminder_sent_at ? new Date(plan.last_reminder_sent_at).getTime() : 0;
    if (Date.now() - lastRem > 24 * 3600 * 1000) {
      await dispatchNotification(supabase, {
        recipientWallet: plan.owner_wallet,
        category: "check_in_reminder",
        title: "Inheritance Check-In Approaching",
        body: `Your vault "${plan.plan_name}" check-in deadline is ${new Date(
          plan.next_check_in_deadline
        ).toUTCString()}. Check in to keep your plan active.`,
        actionUrl: "/inheritance",
      });
      await supabase
        .from("inheritance_plans")
        .update({
          last_reminder_sent_at: nowIso,
          reminder_count: (plan.reminder_count ?? 0) + 1,
        })
        .eq("id", plan.id);
    }
  }

  // B. Trigger begin_inactivity_verification for overdue active plans
  const { data: overdue } = await supabase
    .from("inheritance_plans")
    .select("*")
    .eq("status", "active")
    .lte("next_check_in_deadline", nowIso);

  for (const plan of overdue ?? []) {
    const lockKey = `inheritance:begin:${plan.plan_pda}`;
    if (!(await acquireLock(supabase, lockKey, 60))) continue;

    try {
      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: feePayer.publicKey, isSigner: true, isWritable: false },
          { pubkey: new PublicKey(plan.plan_pda), isSigner: false, isWritable: true },
        ],
        data: anchorDiscriminator("begin_inactivity_verification"),
      });

      const tx = new Transaction().add(ix);
      const sig = await connection.sendTransaction(tx, [feePayer]);
      await connection.confirmTransaction(sig, "confirmed");

      const claimableAt = new Date(
        Date.now() + Number(plan.grace_period_seconds) * 1000
      ).toISOString();

      await supabase
        .from("inheritance_plans")
        .update({
          status: "pending_verification",
          verification_started_at: nowIso,
          claimable_at: claimableAt,
        })
        .eq("id", plan.id);

      await dispatchNotification(supabase, {
        recipientWallet: plan.owner_wallet,
        category: "grace_period_alert",
        title: "Action Required: Inactivity Grace Period Started",
        body: `You missed a check-in for "${plan.plan_name}". Check in before ${new Date(
          claimableAt
        ).toUTCString()} to cancel beneficiary claim activation.`,
        actionUrl: "/inheritance",
      });
    } catch (err) {
      console.error(`[inheritance] begin_inactivity failed for ${plan.plan_pda}:`, err);
    } finally {
      await releaseLock(supabase, lockKey);
    }
  }

  // C. Trigger finalize_claim_eligibility after grace period ends
  const { data: readyToFinalize } = await supabase
    .from("inheritance_plans")
    .select("*, beneficiaries(*)")
    .eq("status", "pending_verification")
    .lte("claimable_at", nowIso);

  for (const plan of readyToFinalize ?? []) {
    const lockKey = `inheritance:finalize:${plan.plan_pda}`;
    if (!(await acquireLock(supabase, lockKey, 60))) continue;

    try {
      const ix = new TransactionInstruction({
        programId,
        keys: [
          { pubkey: feePayer.publicKey, isSigner: true, isWritable: false },
          { pubkey: new PublicKey(plan.plan_pda), isSigner: false, isWritable: true },
          { pubkey: new PublicKey(plan.vault_pda), isSigner: false, isWritable: false },
        ],
        data: anchorDiscriminator("finalize_claim_eligibility"),
      });

      const tx = new Transaction().add(ix);
      const sig = await connection.sendTransaction(tx, [feePayer]);
      await connection.confirmTransaction(sig, "confirmed");

      await supabase
        .from("inheritance_plans")
        .update({ status: "claimable" })
        .eq("id", plan.id);

      for (const b of plan.beneficiaries ?? []) {
        await dispatchNotification(supabase, {
          recipientWallet: b.beneficiary_wallet,
          category: "beneficiary_claim",
          title: "Inheritance Allocation Ready to Claim",
          body: `You were designated as a beneficiary (${(b.allocation_bps / 100).toFixed(
            2
          )}%) on "${plan.plan_name}". Connect your Solana wallet to review conditions and claim your assets.`,
          actionUrl: "/beneficiaries",
        });
      }
    } catch (err) {
      console.error(`[inheritance] finalize_claim failed for ${plan.plan_pda}:`, err);
    } finally {
      await releaseLock(supabase, lockKey);
    }
  }
}
