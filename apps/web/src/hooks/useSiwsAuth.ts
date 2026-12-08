"use client";

import { useState, useCallback } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import bs58 from "bs58";

export function useSiwsAuth() {
  const { publicKey, signMessage } = useWallet();
  const [authenticating, setAuthenticating] = useState(false);
  const [authenticated, setAuthenticated] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const signIn = useCallback(async () => {
    if (!publicKey || !signMessage) {
      setError("Connected wallet does not support message signing.");
      return false;
    }

    setAuthenticating(true);
    setError(null);
    try {
      const nonceRes = await fetch("/api/auth/nonce", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ walletAddress: publicKey.toBase58() }),
      });
      if (!nonceRes.ok) throw new Error("Failed to obtain sign-in challenge");
      const { nonce, message } = await nonceRes.json();

      const encoded = new TextEncoder().encode(message);
      const signatureBytes = await signMessage(encoded);
      const signature = bs58.encode(signatureBytes);

      const verifyRes = await fetch("/api/auth/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          walletAddress: publicKey.toBase58(),
          signature,
          nonce,
        }),
      });
      if (!verifyRes.ok) throw new Error("Signature verification rejected");

      setAuthenticated(true);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
      return false;
    } finally {
      setAuthenticating(false);
    }
  }, [publicKey, signMessage]);

  return { signIn, authenticating, authenticated, error };
}
