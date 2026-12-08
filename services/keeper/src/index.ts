import "dotenv/config";
import { getConnection, getFeePayer, getSupabase } from "./lib/clients.js";
import { runInheritanceMonitor } from "./workers/checkinMonitor.js";
import { runPaymentExecutor } from "./workers/paymentExecutor.js";
import { runTxConfirmer } from "./workers/txConfirmer.js";

const POLL_MS = Number(process.env.KEEPER_POLL_INTERVAL_MS || 30_000);
let running = true;

async function tick() {
  const supabase = getSupabase();
  const connection = getConnection();
  const feePayer = getFeePayer();

  await runInheritanceMonitor(supabase, connection, feePayer);
  await runPaymentExecutor(supabase, connection, feePayer);
  await runTxConfirmer(supabase, connection);
}

async function main() {
  console.log(`[keeper] Trust Fund automation worker started (interval=${POLL_MS}ms)`);
  while (running) {
    try {
      await tick();
    } catch (err) {
      console.error("[keeper] cycle error:", err);
    }
    await new Promise((r) => setTimeout(r, POLL_MS));
  }
}

process.on("SIGINT", () => {
  running = false;
  console.log("[keeper] shutting down gracefully...");
});
process.on("SIGTERM", () => {
  running = false;
  console.log("[keeper] shutting down gracefully...");
});

main();
