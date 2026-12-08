import { NextRequest, NextResponse } from "next/server";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { SignJWT } from "jose";
import { z } from "zod";
import { createServiceSupabase } from "@/lib/supabase/server";
import { checkRateLimit, getClientIp } from "@/lib/security/rateLimit";

const VerifySchema = z.object({
  walletAddress: z.string().min(32).max(44),
  signature: z.string().min(64),
  nonce: z.string().uuid(),
});

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rl = await checkRateLimit(`auth:verify:${ip}`, 10, 60);
  if (!rl.allowed) {
    return NextResponse.json({ error: "Too many authentication attempts" }, { status: 429 });
  }

  try {
    const body = await req.json();
    const parsed = VerifySchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
    }

    const { walletAddress, signature, nonce } = parsed.data;
    const supabase = createServiceSupabase();

    const { data: nonceRow, error: nonceErr } = await supabase
      .from("auth_nonces")
      .select("*")
      .eq("nonce", nonce)
      .eq("wallet_address", walletAddress)
      .eq("used", false)
      .gt("expires_at", new Date().toISOString())
      .single();

    if (nonceErr || !nonceRow) {
      return NextResponse.json({ error: "Invalid or expired challenge" }, { status: 401 });
    }

    const domain = process.env.NEXT_PUBLIC_APP_DOMAIN || "localhost:3000";
    const message = `Trust Fund Authentication\nDomain: ${domain}\nWallet: ${walletAddress}\nNonce: ${nonce}`;
    const messageBytes = new TextEncoder().encode(message);
    const signatureBytes = bs58.decode(signature);
    const pubkeyBytes = bs58.decode(walletAddress);

    const isValid = nacl.sign.detached.verify(messageBytes, signatureBytes, pubkeyBytes);
    if (!isValid) {
      return NextResponse.json({ error: "Signature verification failed" }, { status: 401 });
    }

    await supabase.from("auth_nonces").update({ used: true }).eq("nonce", nonce);
    await supabase
      .from("users")
      .upsert({ wallet_address: walletAddress }, { onConflict: "wallet_address" });

    const secret = new TextEncoder().encode(process.env.AUTH_JWT_SECRET!);
    const token = await new SignJWT({ wallet_address: walletAddress, role: "authenticated" })
      .setProtectedHeader({ alg: "HS256" })
      .setIssuedAt()
      .setExpirationTime("24h")
      .sign(secret);

    const res = NextResponse.json({ authenticated: true, walletAddress });
    res.cookies.set("tf_session", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    return res;
  } catch (err) {
    console.error("SIWS verify error:", err);
    return NextResponse.json({ error: "Authentication error" }, { status: 500 });
  }
}
