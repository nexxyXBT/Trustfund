import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { z } from "zod";
import { createServiceSupabase } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";

const NonceSchema = z.object({
  walletAddress: z.string().min(32).max(44),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`auth:nonce:${ip}`, 15, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many requests" }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = NonceSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid wallet address" }, { status: 400 });
    }

    const nonce = crypto.randomUUID();
    const expiresAt = new Date(Date.now() + 5 * 60 * 1000).toISOString();
    const supabase = createServiceSupabase();

    const { error } = await supabase.from("auth_nonces").insert({
      nonce,
      wallet_address: parsed.data.walletAddress,
      expires_at: expiresAt,
    });

    if (error) {
      return NextResponse.json({ error: "Failed to issue challenge" }, { status: 500 });
    }

    const domain = process.env.NEXT_PUBLIC_APP_DOMAIN || "localhost:3000";
    const message = `Trust Fund Authentication\nDomain: ${domain}\nWallet: ${parsed.data.walletAddress}\nNonce: ${nonce}`;

    return NextResponse.json({ nonce, message, expiresAt });
  } catch (err) {
    console.error("SIWS nonce error:", err);
    return NextResponse.json({ error: "Internal server error" }, { status: 500 });
  }
}
