import { NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/auth/session";
import { createServiceSupabase } from "@/lib/supabase/server";
import { SOLANA_NETWORK } from "@/config/solana";

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("activity_events")
    .select("*")
    .eq("wallet_address", session.walletAddress)
    .eq("network", SOLANA_NETWORK)
    .order("created_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: "Failed to load transactions" }, { status: 500 });
  return NextResponse.json({ events: data ?? [] });
}
