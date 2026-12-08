import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedSession } from "@/lib/auth/session";
import { createServiceSupabase } from "@/lib/supabase/server";
import { checkRateLimit } from "@/lib/security/rateLimit";
import { SOLANA_NETWORK } from "@/config/solana";

const CreateScheduleMetaSchema = z.object({
  schedulePda: z.string().min(32).max(44),
  vaultPda: z.string().min(32).max(44),
  scheduleIdU64: z.number().int().nonnegative(),
  paymentName: z.string().min(1).max(80),
  recipientName: z.string().min(1).max(80),
  recipientWallet: z.string().min(32).max(44),
  tokenMint: z.string().min(32).max(44),
  tokenSymbol: z.string().min(1).max(12),
  amountRaw: z.string().regex(/^\d+$/),
  intervalSeconds: z.number().int().min(60),
  frequencyLabel: z.string().min(1).max(32),
  startAt: z.string().datetime(),
  endAt: z.string().datetime().nullable().optional(),
});

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("payment_schedules")
    .select("*")
    .eq("owner_wallet", session.walletAddress)
    .eq("network", SOLANA_NETWORK)
    .order("created_at", { ascending: false });

  if (error) return NextResponse.json({ error: "Failed to fetch schedules" }, { status: 500 });
  return NextResponse.json({ schedules: data ?? [] });
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const rl = await checkRateLimit(`payments:create:${session.walletAddress}`, 20, 60);
  if (!rl.allowed) return NextResponse.json({ error: "Rate limit exceeded" }, { status: 429 });

  const body = await req.json();
  const parsed = CreateScheduleMetaSchema.safeParse(body);
  if (!parsed.success) return NextResponse.json({ error: "Invalid payment schedule" }, { status: 400 });

  const p = parsed.data;
  const supabase = createServiceSupabase();
  const { data, error } = await supabase
    .from("payment_schedules")
    .upsert(
      {
        schedule_pda: p.schedulePda,
        vault_pda: p.vaultPda,
        schedule_id_u64: p.scheduleIdU64,
        owner_wallet: session.walletAddress,
        payment_name: p.paymentName,
        recipient_name: p.recipientName,
        recipient_wallet: p.recipientWallet,
        token_mint: p.tokenMint,
        token_symbol: p.tokenSymbol,
        amount_raw: p.amountRaw,
        interval_seconds: p.intervalSeconds,
        frequency_label: p.frequencyLabel,
        start_at: p.startAt,
        end_at: p.endAt ?? null,
        next_execution_at: p.startAt,
        status: "active",
        network: SOLANA_NETWORK,
      },
      { onConflict: "schedule_pda" }
    )
    .select()
    .single();

  if (error) return NextResponse.json({ error: "Failed to save schedule" }, { status: 500 });
  return NextResponse.json({ schedule: data });
}
