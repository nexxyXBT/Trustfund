import { SupabaseClient } from "@supabase/supabase-js";

export interface NotificationPayload {
  recipientWallet: string;
  category:
    | "check_in_reminder"
    | "grace_period_alert"
    | "beneficiary_claim"
    | "payment_executed"
    | "payment_failed";
  title: string;
  body: string;
  actionUrl?: string;
}

export async function dispatchNotification(
  supabase: SupabaseClient,
  payload: NotificationPayload
): Promise<void> {
  // 1. Always write in-app notification
  await supabase.from("notifications").insert({
    recipient_wallet: payload.recipientWallet,
    channel: "in_app",
    category: payload.category,
    title: payload.title,
    body: payload.body,
    action_url: payload.actionUrl ?? null,
    delivered_at: new Date().toISOString(),
  });

  // 2. Optional external email/webhook bridge
  const webhookUrl = process.env.NOTIFICATION_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-TrustFund-Secret": process.env.NOTIFICATION_WEBHOOK_SECRET || "",
        },
        body: JSON.stringify(payload),
      });
    } catch (err) {
      console.error("[notifier] external webhook delivery failed:", err);
    }
  }
}
