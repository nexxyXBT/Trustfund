import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedSession } from "@/lib/auth/session";
import { createServiceSupabase } from "@/lib/supabase/server";
import { SOLANA_NETWORK } from "@/config/solana";

const SyncPlanSchema = z.object({
  planPda: z.string().min(32).max(44),
  vaultPda: z.string().min(32).max(44),
  planName: z.string().min(1).max(80).default("Primary Legacy Vault"),
  tokenMint: z.string().min(32).max(44),
  tokenSymbol: z.string().min(1).max(12),
  checkInIntervalSeconds: z.number().int().min(60),
  gracePeriodSeconds: z.number().int().min(60),
  lastCheckInAt: z.string().datetime(),
  status: z.enum(["active", "paused", "pending_verification", "claimable", "completed"]),
});

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("inheritance_plans")
    .select("*, beneficiaries(*)")
    .eq("owner_wallet", session.walletAddress)
    .eq("network", SOLANA_NETWORK);

  if (error) {
    return NextResponse.json({ error: "Failed to load inheritance metadata" }, { status: 500 });
  }

  return NextResponse.json({ plans: data ?? [] });
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = SyncPlanSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan metadata" }, { status: 400 });
  }

  const p = parsed.data;
  const nextDeadline = new Date(
    new Date(p.lastCheckInAt).getTime() + p.checkInIntervalSeconds * 1000
  ).toISOString();

  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("inheritance_plans")
    .upsert(
      {
        plan_pda: p.planPda,
        vault_pda: p.vaultPda,
        owner_wallet: session.walletAddress,
        plan_name: p.planName,
        token_mint: p.tokenMint,
        token_symbol: p.tokenSymbol,
        check_in_interval_seconds: p.checkInIntervalSeconds,
        grace_period_seconds: p.gracePeriodSeconds,
        last_check_in_at: p.lastCheckInAt,
        next_check_in_deadline: nextDeadline,
        status: p.status,
        network: SOLANA_NETWORK,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "plan_pda" }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to sync plan metadata" }, { status: 500 });
  }

  return NextResponse.json({ plan: data });
}
