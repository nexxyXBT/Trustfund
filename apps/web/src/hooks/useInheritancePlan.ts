"use client";

import { useEffect, useState, useCallback } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import { getActiveTokens } from "@/config/solana";
import {
  fetchOnChainInheritancePlan,
  OnChainInheritancePlan,
} from "@/lib/solana/inheritance";

export function useInheritancePlan(tokenSymbol: "USDC" | "SOL" = "USDC") {
  const { connection } = useConnection();
  const { publicKey } = useWallet();
  const [plan, setPlan] = useState<OnChainInheritancePlan | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!publicKey) {
      setPlan(null);
      return;
    }

    setLoading(true);
    setError(null);
    try {
      const tokens = getActiveTokens();
      const mint = new PublicKey(tokens[tokenSymbol].mint);
      const onChain = await fetchOnChainInheritancePlan(connection, publicKey, mint);
      setPlan(onChain);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to query on-chain plan");
    } finally {
      setLoading(false);
    }
  }, [connection, publicKey, tokenSymbol]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  return { plan, loading, error, refresh };
}
