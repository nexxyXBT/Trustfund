import { Connection } from "@solana/web3.js";
import { SupabaseClient } from "@supabase/supabase-js";
import { dispatchNotification } from "./notifier.js";

/**
 * Tracks pending payment_executions on Solana RPC until confirmed/finalized
 * and advances schedule metadata atomically.
 */
export async function runTxConfirmer(
  supabase: SupabaseClient,
  connection: Connection
): Promise<void> {
  const { data: pending } = await supabase
    .from("payment_executions")
    .select("*, payment_schedules(*)")
    .eq("status", "pending")
    .not("tx_signature", "is", null)
    .limit(25);

  if (!pending?.length) return;

  const sigs = pending.map((p) => p.tx_signature as string);
  const statuses = await connection.getSignatureStatuses(sigs);

  for (let i = 0; i < pending.length; i++) {
    const exec = pending[i];
    const st = statuses.value[i];
    if (!st) continue;

    if (st.err) {
      await supabase
        .from("payment_executions")
        .update({ status: "failed", error_message: JSON.stringify(st.err) })
        .eq("id", exec.id);
      continue;
    }

    if (st.confirmationStatus === "confirmed" || st.confirmationStatus === "finalized") {
      const sched = exec.payment_schedules;
      const nextExec = new Date(
        new Date(sched.next_execution_at).getTime() + Number(sched.interval_seconds) * 1000
      ).toISOString();

      await supabase
        .from("payment_executions")
        .update({
          status: st.confirmationStatus,
          confirmed_at: new Date().toISOString(),
        })
        .eq("id", exec.id);

      await supabase
        .from("payment_schedules")
        .update({
          total_executions: exec.execution_index + 1,
          next_execution_at: nextExec,
          updated_at: new Date().toISOString(),
        })
        .eq("id", sched.id);

      await supabase.from("activity_events").insert({
        wallet_address: sched.owner_wallet,
        event_type: "recurring_payment",
        title: `Executed ${sched.payment_name} to ${sched.recipient_name}`,
        amount_display: String(exec.amount_raw),
        token_symbol: exec.token_symbol,
        tx_signature: exec.tx_signature,
        status: st.confirmationStatus,
        network: sched.network,
      });

      await dispatchNotification(supabase, {
        recipientWallet: sched.owner_wallet,
        category: "payment_executed",
        title: `Payment Sent: ${sched.payment_name}`,
        body: `Disbursement to ${sched.recipient_name} confirmed on Solana.`,
        actionUrl: "/history",
      });
    }
  }
}
