import "server-only";
import { cookies } from "next/headers";
import { jwtVerify } from "jose";

export interface VerifiedSession {
  walletAddress: string;
}

export async function getVerifiedSession(): Promise<VerifiedSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get("tf_session")?.value;
  if (!token) return null;

  const secretRaw = process.env.AUTH_JWT_SECRET;
  if (!secretRaw) return null;

  try {
    const secret = new TextEncoder().encode(secretRaw);
    const { payload } = await jwtVerify(token, secret);
    const walletAddress = payload.wallet_address;
    if (typeof walletAddress !== "string" || walletAddress.length < 32) {
      return null;
    }
    return { walletAddress };
  } catch {
    return null;
  }
}
