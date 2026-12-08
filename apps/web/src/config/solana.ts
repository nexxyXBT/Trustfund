import { Cluster, PublicKey } from "@solana/web3.js";

export type SupportedNetwork = "devnet" | "mainnet-beta";

export interface TokenConfig {
  symbol: string;
  name: string;
  mint: string;
  decimals: number;
  isNative?: boolean;
}

export const SOLANA_NETWORK: SupportedNetwork =
  (process.env.NEXT_PUBLIC_SOLANA_NETWORK as SupportedNetwork) === "mainnet-beta"
    ? "mainnet-beta"
    : "devnet";

export const SOLANA_RPC_URL: string =
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
  (SOLANA_NETWORK === "mainnet-beta"
    ? "https://api.mainnet-beta.solana.com"
    : "https://api.devnet.solana.com");

export const TRUST_FUND_PROGRAM_ID = new PublicKey(
  process.env.NEXT_PUBLIC_TRUST_FUND_PROGRAM_ID ||
    "TrstFnd111111111111111111111111111111111111"
);

export const SUPPORTED_TOKENS: Record<SupportedNetwork, Record<string, TokenConfig>> = {
  devnet: {
    USDC: {
      symbol: "USDC",
      name: "USD Coin (Devnet)",
      mint: "4zMMC9srt5Ri5X14GAgXhaHii3GnPAEERYPJgZJDncDU",
      decimals: 6,
    },
    SOL: {
      symbol: "SOL",
      name: "Solana",
      mint: "So11111111111111111111111111111111111111112",
      decimals: 9,
      isNative: true,
    },
  },
  "mainnet-beta": {
    USDC: {
      symbol: "USDC",
      name: "USD Coin",
      mint: "EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v",
      decimals: 6,
    },
    SOL: {
      symbol: "SOL",
      name: "Solana",
      mint: "So11111111111111111111111111111111111111112",
      decimals: 9,
      isNative: true,
    },
  },
};

export function getActiveTokens(): Record<string, TokenConfig> {
  return SUPPORTED_TOKENS[SOLANA_NETWORK];
}

export function getExplorerUrl(
  signatureOrAddress: string,
  type: "tx" | "address" = "tx"
): string {
  const clusterParam = SOLANA_NETWORK === "devnet" ? "?cluster=devnet" : "";
  return `https://explorer.solana.com/${type}/${signatureOrAddress}${clusterParam}`;
}

export function getCluster(): Cluster {
  return SOLANA_NETWORK;
}
