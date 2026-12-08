import { NextResponse } from "next/server";
import { getVerifiedSession } from "@/lib/auth/session";
import { createServiceSupabase } from "@/lib/supabase/server";

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("payment_executions")
    .select("*, payment_schedules!inner(owner_wallet, payment_name, recipient_name)")
    .eq("payment_schedules.owner_wallet", session.walletAddress)
    .order("executed_at", { ascending: false })
    .limit(100);

  if (error) return NextResponse.json({ error: "Failed to load payment history" }, { status: 500 });
  return NextResponse.json({ executions: data ?? [] });
}
