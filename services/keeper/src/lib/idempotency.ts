import crypto from "crypto";
import { SupabaseClient } from "@supabase/supabase-js";

const HOLDER_ID = `keeper-${process.pid}-${crypto.randomBytes(4).toString("hex")}`;

/**
 * Acquires a short-lived distributed lock in Supabase so multiple keeper replicas
 * cannot double-submit the same crank transaction.
 */
export async function acquireLock(
  supabase: SupabaseClient,
  lockKey: string,
  ttlSeconds = 60
): Promise<boolean> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlSeconds * 1000).toISOString();

  // Purge stale lock if expired
  await supabase
    .from("keeper_locks")
    .delete()
    .eq("lock_key", lockKey)
    .lt("expires_at", now.toISOString());

  const { error } = await supabase.from("keeper_locks").insert({
    lock_key: lockKey,
    holder_id: HOLDER_ID,
    expires_at: expiresAt,
  });

  return !error;
}

export async function releaseLock(supabase: SupabaseClient, lockKey: string): Promise<void> {
  await supabase
    .from("keeper_locks")
    .delete()
    .eq("lock_key", lockKey)
    .eq("holder_id", HOLDER_ID);
}
