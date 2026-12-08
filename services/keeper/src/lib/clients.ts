import { Connection, Keypair, PublicKey } from "@solana/web3.js";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import bs58 from "bs58";

export function getSupabase(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Keeper missing Supabase credentials");
  return createClient(url, key, { auth: { persistSession: false } });
}

export function getConnection(): Connection {
  const rpc = process.env.KEEPER_RPC_URL || "https://api.devnet.solana.com";
  return new Connection(rpc, "confirmed");
}

export function getFeePayer(): Keypair {
  const secret = process.env.KEEPER_FEE_PAYER_SECRET;
  if (!secret) throw new Error("KEEPER_FEE_PAYER_SECRET not set");
  if (secret.trim().startsWith("[")) {
    return Keypair.fromSecretKey(Uint8Array.from(JSON.parse(secret)));
  }
  return Keypair.fromSecretKey(bs58.decode(secret.trim()));
}

export function getProgramId(): PublicKey {
  return new PublicKey(
    process.env.NEXT_PUBLIC_TRUST_FUND_PROGRAM_ID ||
      "TrstFnd111111111111111111111111111111111111"
  );
}
