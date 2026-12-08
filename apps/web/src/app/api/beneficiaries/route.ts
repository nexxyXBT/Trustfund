import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getVerifiedSession } from "@/lib/auth/session";
import { createServiceSupabase } from "@/lib/supabase/server";

const UpsertBeneficiarySchema = z.object({
  planId: z.string().uuid(),
  beneficiaryPda: z.string().min(32).max(44),
  beneficiaryWallet: z.string().min(32).max(44),
  label: z.string().min(1).max(60),
  relationship: z.string().max(40).optional(),
  contactEmail: z.string().email().optional().or(z.literal("")),
  allocationBps: z.number().int().min(1).max(10000),
});

export async function GET() {
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const supabase = createServiceSupabase();
  // Returns claims where the connected wallet is designated as a beneficiary
  const { data, error } = await supabase
    .from("beneficiaries")
    .select("*, inheritance_plans(*)")
    .eq("beneficiary_wallet", session.walletAddress);

  if (error) {
    return NextResponse.json({ error: "Failed to fetch beneficiary claims" }, { status: 500 });
  }

  return NextResponse.json({ claims: data ?? [] });
}

export async function POST(req: NextRequest) {
  const session = await getVerifiedSession();
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await req.json();
  const parsed = UpsertBeneficiarySchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid beneficiary payload" }, { status: 400 });
  }

  const supabase = createServiceSupabase();
  // Verify plan ownership strictly in DAL
  const { data: plan } = await supabase
    .from("inheritance_plans")
    .select("id, owner_wallet")
    .eq("id", parsed.data.planId)
    .single();

  if (!plan || plan.owner_wallet !== session.walletAddress) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const { data, error } = await supabase
    .from("beneficiaries")
    .upsert(
      {
        plan_id: parsed.data.planId,
        beneficiary_pda: parsed.data.beneficiaryPda,
        beneficiary_wallet: parsed.data.beneficiaryWallet,
        label: parsed.data.label,
        relationship: parsed.data.relationship || null,
        contact_email: parsed.data.contactEmail || null,
        allocation_bps: parsed.data.allocationBps,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "beneficiary_pda" }
    )
    .select()
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to save beneficiary metadata" }, { status: 500 });
  }

  return NextResponse.json({ beneficiary: data });
}
