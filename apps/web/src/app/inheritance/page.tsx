"use client";

import React, { useState, useEffect } from "react";
import Link from "next/link";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import {
  Clock,
  AlertTriangle,
  CheckCircle2,
  PauseCircle,
  PlayCircle,
  ExternalLink,
  ArrowDownToLine,
  ArrowUpFromLine,
} from "lucide-react";
import { useInheritancePlan } from "@/hooks/useInheritancePlan";
import { getActiveTokens, getExplorerUrl } from "@/config/solana";
import { simulateBeforeSign } from "@/lib/solana/inheritance";
import {
  buildDepositInheritanceTx,
  buildInitializeInheritanceTx,
  buildOwnerCheckInTx,
  buildPauseInheritanceTx,
  buildWithdrawInheritanceTx,
} from "@/lib/solana/transactions";

const INTERVAL_PRESETS = [
  { label: "7 Days", days: 7 },
  { label: "14 Days", days: 14 },
  { label: "30 Days", days: 30 },
  { label: "60 Days", days: 60 },
  { label: "90 Days", days: 90 },
];

function formatCountdown(targetUnixSec: number, nowSec: number): string {
  const diff = Math.max(0, targetUnixSec - nowSec);
  const days = Math.floor(diff / 86400);
  const hours = Math.floor((diff % 86400) / 3600);
  const mins = Math.floor((diff % 3600) / 60);
  const secs = diff % 60;
  return `${days}d ${hours}h ${mins}m ${secs}s`;
}

export default function InheritancePage() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();
  const [selectedToken, setSelectedToken] = useState<"USDC" | "SOL">("USDC");
  const { plan, loading, error, refresh } = useInheritancePlan(selectedToken);

  const [intervalDays, setIntervalDays] = useState<number>(30);
  const [graceDays, setGraceDays] = useState<number>(14);
  const [depositAmount, setDepositAmount] = useState("");
  const [withdrawAmount, setWithdrawAmount] = useState("");
  const [nowSec, setNowSec] = useState(() => Math.floor(Date.now() / 1000));
  const [txPending, setTxPending] = useState(false);
  const [txNotice, setTxNotice] = useState<{ type: "ok" | "err"; text: string; sig?: string } | null>(null);

  useEffect(() => {
    const timer = setInterval(() => setNowSec(Math.floor(Date.now() / 1000)), 1000);
    return () => clearInterval(timer);
  }, []);

  const tokenCfg = getActiveTokens()[selectedToken];
  const mintPubkey = new PublicKey(tokenCfg.mint);
  const vaultBalanceUi = plan
    ? Number(plan.liveVaultBalanceRaw) / Math.pow(10, tokenCfg.decimals)
    : 0;
  const nextDeadline = plan ? plan.lastCheckIn + plan.checkInInterval : 0;

  async function submitSignedTx(buildFn: () => Promise<import("@solana/web3.js").Transaction>, successLabel: string) {
    if (!publicKey) return;
    setTxPending(true);
    setTxNotice(null);
    try {
      const tx = await buildFn();
      const sim = await simulateBeforeSign(connection, tx, publicKey);
      if (!sim.ok) {
        throw new Error(sim.error || "Transaction simulation rejected");
      }
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      setTxNotice({ type: "ok", text: successLabel, sig });
      await refresh();
    } catch (err) {
      setTxNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Transaction failed",
      });
    } finally {
      setTxPending(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Inheritance Vault</h1>
          <p className="text-sm text-[#8B93A7]">
            Non-custodial dead-man&apos;s switch with configurable inactivity verification and grace period.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#1E2430] bg-[#0D1017] p-1">
          {(["USDC", "SOL"] as const).map((sym) => (
            <button
              key={sym}
              onClick={() => setSelectedToken(sym)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                selectedToken === sym ? "bg-[#171C26] text-white" : "text-[#8B93A7] hover:text-white"
              }`}
            >
              {sym} Vault
            </button>
          ))}
        </div>
      </div>

      {error && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {txNotice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            txNotice.type === "ok"
              ? "border-emerald-900/60 bg-emerald-950/30 text-emerald-200"
              : "border-red-900/60 bg-red-950/30 text-red-300"
          }`}
        >
          <div className="flex items-start gap-2.5">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{txNotice.text}</span>
          </div>
          {txNotice.sig && (
            <a
              href={getExplorerUrl(txNotice.sig, "tx")}
              target="_blank"
              rel="noreferrer"
              className="text-xs underline inline-flex items-center gap-1 shrink-0"
            >
              Explorer <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      {!plan ? (
        <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 max-w-2xl space-y-6">
          <div>
            <h2 className="text-lg font-medium text-white">
              Initialize {selectedToken} Inheritance Plan
            </h2>
            <p className="mt-1 text-sm text-[#8B93A7]">
              Funds are held exclusively by your on-chain Program Derived Address (PDA). Transactions are simulated before signing.
            </p>
          </div>

          <div className="space-y-3">
            <label className="text-xs uppercase tracking-wider text-[#7D8596] block">Check-In Interval</label>
            <div className="flex flex-wrap gap-2">
              {INTERVAL_PRESETS.map((preset) => (
                <button
                  key={preset.days}
                  type="button"
                  onClick={() => setIntervalDays(preset.days)}
                  className={`px-3 py-2 rounded-lg text-xs font-medium border transition-colors ${
                    intervalDays === preset.days
                      ? "bg-[#E6E9EF] text-[#090B0F] border-[#E6E9EF]"
                      : "bg-[#0D1017] text-[#C4CBD8] border-[#262E3D] hover:border-[#3A455B]"
                  }`}
                >
                  {preset.label}
                </button>
              ))}
            </div>
            <div className="flex items-center gap-3 pt-1">
              <span className="text-xs text-[#8B93A7]">Custom days:</span>
              <input
                type="number"
                min={1}
                max={365}
                value={intervalDays}
                onChange={(e) => setIntervalDays(Math.max(1, Number(e.target.value)))}
                className="w-24 rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-1.5 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs uppercase tracking-wider text-[#7D8596] block">
              Challenge Grace Period (Days)
            </label>
            <input
              type="number"
              min={1}
              max={180}
              value={graceDays}
              onChange={(e) => setGraceDays(Math.max(1, Number(e.target.value)))}
              className="w-28 rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
            />
          </div>

          <button
            type="button"
            disabled={!publicKey || loading || txPending}
            onClick={() =>
              submitSignedTx(async () => {
                const { tx } = await buildInitializeInheritanceTx(
                  publicKey!,
                  mintPubkey,
                  intervalDays * 86400,
                  graceDays * 86400
                );
                return tx;
              }, `${selectedToken} inheritance vault initialized on-chain.`)
            }
            className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-sm font-semibold hover:bg-white transition-colors disabled:opacity-50"
          >
            {txPending ? "Simulating & Signing..." : "Create On-Chain Inheritance Vault"}
          </button>
        </div>
      ) : (
        <div className="space-y-6">
          <div className="grid grid-cols-1 md:grid-cols-4 gap-4">
            <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
              <span className="text-xs uppercase tracking-wider text-[#7D8596]">Vault Balance</span>
              <p className="mt-2 text-2xl font-semibold text-white">
                {vaultBalanceUi.toLocaleString(undefined, { minimumFractionDigits: 2 })} {selectedToken}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
              <span className="text-xs uppercase tracking-wider text-[#7D8596]">Plan Status</span>
              <p className="mt-2 text-lg font-semibold text-emerald-400 capitalize">
                {plan.status.replace("_", " ")}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
              <span className="text-xs uppercase tracking-wider text-[#7D8596]">Time Remaining</span>
              <p className="mt-2 text-lg font-mono font-semibold text-white">
                {formatCountdown(nextDeadline, nowSec)}
              </p>
            </div>
            <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
              <span className="text-xs uppercase tracking-wider text-[#7D8596]">Allocated</span>
              <p className="mt-2 text-2xl font-semibold text-white">
                {(plan.totalAllocationBps / 100).toFixed(0)}%
              </p>
              <Link href="/beneficiaries" className="text-xs text-[#8B93A7] hover:text-white underline">
                Manage {plan.beneficiaryCount} beneficiaries
              </Link>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-900/50 bg-[#111816] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="flex items-start gap-3">
              <CheckCircle2 className="h-6 w-6 text-emerald-400 shrink-0 mt-0.5" />
              <div>
                <h2 className="text-base font-semibold text-white">Proof of Activity Check-In</h2>
                <p className="text-xs text-[#8B93A7] mt-1">
                  Last check-in: {new Date(plan.lastCheckIn * 1000).toLocaleString()} · Next deadline:{" "}
                  {new Date(nextDeadline * 1000).toLocaleString()}
                </p>
              </div>
            </div>
            <button
              disabled={txPending}
              onClick={() =>
                submitSignedTx(
                  () => buildOwnerCheckInTx(publicKey!, mintPubkey),
                  "Activity check-in confirmed on Solana."
                )
              }
              className="px-6 py-3 rounded-lg bg-emerald-400 text-[#090B0F] text-sm font-semibold hover:bg-emerald-300 transition-colors shrink-0 disabled:opacity-50"
            >
              CHECK IN NOW
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4">
              <div className="flex items-center gap-2 text-white font-medium">
                <ArrowDownToLine className="h-4 w-4 text-emerald-400" />
                <h3>Deposit to Vault</h3>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder={`Amount (${selectedToken})`}
                  value={depositAmount}
                  onChange={(e) => setDepositAmount(e.target.value)}
                  className="flex-1 rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
                />
                <button
                  disabled={txPending || !depositAmount}
                  onClick={() =>
                    submitSignedTx(
                      () =>
                        buildDepositInheritanceTx(
                          publicKey!,
                          mintPubkey,
                          BigInt(Math.round(Number(depositAmount) * Math.pow(10, tokenCfg.decimals)))
                        ),
                      `Deposited ${depositAmount} ${selectedToken} into inheritance vault.`
                    )
                  }
                  className="px-4 py-2 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-sm font-semibold hover:bg-white disabled:opacity-50"
                >
                  Deposit
                </button>
              </div>
            </div>

            <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4">
              <div className="flex items-center gap-2 text-white font-medium">
                <ArrowUpFromLine className="h-4 w-4 text-amber-400" />
                <h3>Withdraw from Vault</h3>
              </div>
              <div className="flex gap-2">
                <input
                  type="number"
                  placeholder={`Amount (${selectedToken})`}
                  value={withdrawAmount}
                  onChange={(e) => setWithdrawAmount(e.target.value)}
                  className="flex-1 rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
                />
                <button
                  disabled={txPending || !withdrawAmount}
                  onClick={() =>
                    submitSignedTx(
                      () =>
                        buildWithdrawInheritanceTx(
                          publicKey!,
                          mintPubkey,
                          BigInt(Math.round(Number(withdrawAmount) * Math.pow(10, tokenCfg.decimals)))
                        ),
                      `Withdrew ${withdrawAmount} ${selectedToken} from inheritance vault.`
                    )
                  }
                  className="px-4 py-2 rounded-lg border border-[#262E3D] bg-[#171C26] text-white text-sm font-medium hover:bg-[#1E2430] disabled:opacity-50"
                >
                  Withdraw
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
            <div className="text-xs text-[#8B93A7]">
              <span>Plan PDA: </span>
              <a
                href={getExplorerUrl(plan.planPda, "address")}
                target="_blank"
                rel="noreferrer"
                className="font-mono text-[#C4CBD8] hover:text-white inline-flex items-center gap-1"
              >
                {plan.planPda.slice(0, 12)}...{plan.planPda.slice(-8)}
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
            <div className="flex items-center gap-3">
              <button
                disabled={txPending}
                onClick={() =>
                  submitSignedTx(
                    () => buildPauseInheritanceTx(publicKey!, mintPubkey, plan.status !== "paused"),
                    plan.status === "paused" ? "Inheritance plan resumed." : "Inheritance plan paused."
                  )
                }
                className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-[#262E3D] bg-[#171C26] text-xs font-medium text-white hover:bg-[#1E2430]"
              >
                {plan.status === "paused" ? (
                  <>
                    <PlayCircle className="h-4 w-4 text-emerald-400" /> Resume Plan
                  </>
                ) : (
                  <>
                    <PauseCircle className="h-4 w-4 text-amber-400" /> Pause Plan
                  </>
                )}
              </button>
              <button
                onClick={refresh}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-[#262E3D] text-xs text-[#8B93A7] hover:text-white"
              >
                <Clock className="h-3.5 w-3.5" /> Refresh
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
