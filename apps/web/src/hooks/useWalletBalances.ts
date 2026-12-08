"use client";

import { useEffect, useState, useCallback } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";
import { getAssociatedTokenAddressSync } from "@solana/spl-token";
import { getActiveTokens } from "@/config/solana";

export interface WalletBalances {
  sol: number | null;
  usdc: number | null;
  loading: boolean;
  error: string | null;
  refresh: () => Promise<void>;
}

export function useWalletBalances(): WalletBalances {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [sol, setSol] = useState<number | null>(null);
  const [usdc, setUsdc] = useState<number | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const fetchBalances = useCallback(async () => {
    if (!publicKey) {
      setSol(null);
      setUsdc(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const tokens = getActiveTokens();
      const usdcMint = new PublicKey(tokens.USDC.mint);
      const usdcAta = getAssociatedTokenAddressSync(usdcMint, publicKey);

      const [lamports, usdcAccountInfo] = await Promise.all([
        connection.getBalance(publicKey, "confirmed"),
        connection.getTokenAccountBalance(usdcAta, "confirmed").catch(() => null),
      ]);

      setSol(lamports / LAMPORTS_PER_SOL);
      setUsdc(usdcAccountInfo ? Number(usdcAccountInfo.value.uiAmount ?? 0) : 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load on-chain balances");
    } finally {
      setLoading(false);
    }
  }, [connection, publicKey]);

  useEffect(() => {
    fetchBalances();
  }, [fetchBalances]);

  return { sol, usdc, loading, error, refresh: fetchBalances };
}
