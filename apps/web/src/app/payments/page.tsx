"use client";

import React, { useState, useEffect, useCallback } from "react";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";
import {
  Repeat,
  Plus,
  PauseCircle,
  PlayCircle,
  XCircle,
  ExternalLink,
  AlertTriangle,
} from "lucide-react";
import { getActiveTokens, getExplorerUrl } from "@/config/solana";
import { simulateBeforeSign } from "@/lib/solana/inheritance";
import {
  buildCreatePaymentScheduleTx,
  buildScheduleLifecycleTx,
} from "@/lib/solana/transactions";

interface ScheduleRow {
  id: string;
  schedule_pda: string;
  vault_pda: string;
  schedule_id_u64: number;
  payment_name: string;
  recipient_name: string;
  recipient_wallet: string;
  token_symbol: string;
  amount_raw: string;
  frequency_label: string;
  next_execution_at: string;
  total_executions: number;
  status: string;
}

const FREQUENCIES = [
  { label: "Daily", seconds: 86400 },
  { label: "Weekly", seconds: 7 * 86400 },
  { label: "Every 2 Weeks", seconds: 14 * 86400 },
  { label: "Monthly (30d)", seconds: 30 * 86400 },
];

export default function PaymentsPage() {
  const { connection } = useConnection();
  const { publicKey, sendTransaction } = useWallet();

  const [schedules, setSchedules] = useState<ScheduleRow[]>([]);
  const [paymentName, setPaymentName] = useState("");
  const [recipientName, setRecipientName] = useState("");
  const [recipientWallet, setRecipientWallet] = useState("");
  const [tokenSymbol, setTokenSymbol] = useState<"USDC" | "SOL">("USDC");
  const [amount, setAmount] = useState("50");
  const [intervalSec, setIntervalSec] = useState(30 * 86400);
  const [frequencyLabel, setFrequencyLabel] = useState("Monthly (30d)");
  const [startDate, setStartDate] = useState(() => new Date().toISOString().slice(0, 16));
  const [endDate, setEndDate] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [notice, setNotice] = useState<{ type: "ok" | "err"; text: string; sig?: string } | null>(null);

  const loadSchedules = useCallback(async () => {
    try {
      const res = await fetch("/api/payments");
      if (res.ok) {
        const json = await res.json();
        setSchedules(json.schedules ?? []);
      }
    } catch {
      // Unauthenticated or offline
    }
  }, []);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!publicKey) return;
    setNotice(null);

    let recipientPubkey: PublicKey;
    try {
      recipientPubkey = new PublicKey(recipientWallet.trim());
    } catch {
      setNotice({ type: "err", text: "Invalid Solana recipient wallet address." });
      return;
    }

    const numAmount = Number(amount);
    if (!Number.isFinite(numAmount) || numAmount <= 0) {
      setNotice({ type: "err", text: "Payment amount must be greater than zero." });
      return;
    }

    setSubmitting(true);
    try {
      const tokenCfg = getActiveTokens()[tokenSymbol];
      const mint = new PublicKey(tokenCfg.mint);
      const scheduleIdNum = Math.floor(Date.now() / 1000);
      const amountRaw = BigInt(Math.round(numAmount * Math.pow(10, tokenCfg.decimals)));
      const firstTs = Math.floor(new Date(startDate).getTime() / 1000);
      const endTs = endDate ? Math.floor(new Date(endDate).getTime() / 1000) : 0;

      const { tx, schedulePda, vaultAta } = await buildCreatePaymentScheduleTx({
        owner: publicKey,
        recipient: recipientPubkey,
        mint,
        scheduleId: BigInt(scheduleIdNum),
        amountRaw,
        intervalSeconds: intervalSec,
        firstPaymentTs: firstTs,
        endTs,
      });

      const sim = await simulateBeforeSign(connection, tx, publicKey);
      if (!sim.ok) throw new Error(sim.error || "Transaction simulation failed");

      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");

      await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          schedulePda: schedulePda.toBase58(),
          vaultPda: vaultAta.toBase58(),
          scheduleIdU64: scheduleIdNum,
          paymentName: paymentName.trim(),
          recipientName: recipientName.trim(),
          recipientWallet: recipientPubkey.toBase58(),
          tokenMint: tokenCfg.mint,
          tokenSymbol,
          amountRaw: amountRaw.toString(),
          intervalSeconds: intervalSec,
          frequencyLabel,
          startAt: new Date(firstTs * 1000).toISOString(),
          endAt: endTs > 0 ? new Date(endTs * 1000).toISOString() : null,
        }),
      });

      setNotice({
        type: "ok",
        text: `Payment schedule "${paymentName}" created on-chain. Fund its vault to enable automated disbursements.`,
        sig,
      });
      setPaymentName("");
      setRecipientName("");
      setRecipientWallet("");
      await loadSchedules();
    } catch (err) {
      setNotice({
        type: "err",
        text: err instanceof Error ? err.message : "Failed to create schedule",
      });
    } finally {
      setSubmitting(false);
    }
  };

  const handleLifecycle = async (
    sched: ScheduleRow,
    action: "pause_payment_schedule" | "resume_payment_schedule" | "cancel_payment_schedule"
  ) => {
    if (!publicKey) return;
    setSubmitting(true);
    setNotice(null);
    try {
      const tx = await buildScheduleLifecycleTx(publicKey, BigInt(sched.schedule_id_u64), action);
      const sim = await simulateBeforeSign(connection, tx, publicKey);
      if (!sim.ok) throw new Error(sim.error);
      const sig = await sendTransaction(tx, connection);
      await connection.confirmTransaction(sig, "confirmed");
      setNotice({ type: "ok", text: `Updated "${sched.payment_name}" on-chain.`, sig });
      await loadSchedules();
    } catch (err) {
      setNotice({ type: "err", text: err instanceof Error ? err.message : "Action failed" });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Recurring Payments</h1>
        <p className="text-sm text-[#8B93A7]">
          Automate salaries, family allowances, and vendor disbursements from dedicated on-chain PDA vaults.
        </p>
      </div>

      {notice && (
        <div
          className={`rounded-lg border px-4 py-3 text-sm flex items-center justify-between gap-3 ${
            notice.type === "ok"
              ? "border-emerald-900/60 bg-emerald-950/30 text-emerald-200"
              : "border-red-900/60 bg-red-950/30 text-red-300"
          }`}
        >
          <div className="flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" />
            <span>{notice.text}</span>
          </div>
          {notice.sig && (
            <a
              href={getExplorerUrl(notice.sig, "tx")}
              target="_blank"
              rel="noreferrer"
              className="text-xs underline inline-flex items-center gap-1 shrink-0"
            >
              Explorer <ExternalLink className="h-3 w-3" />
            </a>
          )}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <form
          onSubmit={handleCreate}
          className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4"
        >
          <div className="flex items-center gap-2 text-white font-medium">
            <Plus className="h-4 w-4 text-sky-400" />
            <h2>New Payment Schedule</h2>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[#8B93A7]">Payment Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Dad's Allowance, Engineer Salary"
              value={paymentName}
              onChange={(e) => setPaymentName(e.target.value)}
              className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[#8B93A7]">Recipient Name</label>
            <input
              type="text"
              required
              placeholder="e.g. Father, Alex Rivera"
              value={recipientName}
              onChange={(e) => setRecipientName(e.target.value)}
              className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
            />
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[#8B93A7]">Recipient Solana Wallet</label>
            <input
              type="text"
              required
              placeholder="Base58 public key"
              value={recipientWallet}
              onChange={(e) => setRecipientWallet(e.target.value)}
              className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm font-mono text-white"
            />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[#8B93A7]">Asset</label>
              <select
                value={tokenSymbol}
                onChange={(e) => setTokenSymbol(e.target.value as "USDC" | "SOL")}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
              >
                <option value="USDC">USDC</option>
                <option value="SOL">SOL</option>
              </select>
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B93A7]">Amount</label>
              <input
                type="number"
                step="any"
                min="0.01"
                required
                value={amount}
                onChange={(e) => setAmount(e.target.value)}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
              />
            </div>
          </div>

          <div className="space-y-1">
            <label className="text-xs text-[#8B93A7]">Frequency</label>
            <div className="grid grid-cols-2 gap-2">
              {FREQUENCIES.map((f) => (
                <button
                  key={f.label}
                  type="button"
                  onClick={() => {
                    setIntervalSec(f.seconds);
                    setFrequencyLabel(f.label);
                  }}
                  className={`px-2.5 py-2 rounded-lg text-xs border transition-colors ${
                    intervalSec === f.seconds
                      ? "bg-[#E6E9EF] text-[#090B0F] border-[#E6E9EF] font-semibold"
                      : "bg-[#090B0F] text-[#C4CBD8] border-[#262E3D]"
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 gap-3">
            <div className="space-y-1">
              <label className="text-xs text-[#8B93A7]">First Payment Date</label>
              <input
                type="datetime-local"
                required
                value={startDate}
                onChange={(e) => setStartDate(e.target.value)}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-xs text-white"
              />
            </div>
            <div className="space-y-1">
              <label className="text-xs text-[#8B93A7]">Optional End Date</label>
              <input
                type="datetime-local"
                value={endDate}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-xs text-white"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={!publicKey || submitting}
            className="w-full py-2.5 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-sm font-semibold hover:bg-white disabled:opacity-50"
          >
            {submitting ? "Simulating & Signing..." : "Confirm & Create Schedule"}
          </button>
        </form>

        <div className="lg:col-span-2 rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 text-white font-medium">
              <Repeat className="h-4 w-4 text-sky-400" />
              <h2>Active Payment Schedules</h2>
            </div>
            <span className="text-xs text-[#8B93A7]">{schedules.length} configured</span>
          </div>

          {schedules.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#7D8596]">
              No recurring payment schedules yet. Sign in via Settings (SIWS) or create your first schedule on the left.
            </div>
          ) : (
            <div className="divide-y divide-[#1E2430]">
              {schedules.map((s) => {
                const decimals = s.token_symbol === "USDC" ? 6 : 9;
                const uiAmt = Number(s.amount_raw) / Math.pow(10, decimals);
                return (
                  <div key={s.id} className="py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2">
                        <p className="text-sm font-medium text-white">{s.payment_name}</p>
                        <span className="text-[11px] px-2 py-0.5 rounded-full bg-[#171C26] border border-[#262E3D] text-[#A8B1C2] capitalize">
                          {s.status}
                        </span>
                      </div>
                      <p className="text-xs text-[#8B93A7] mt-0.5">
                        To {s.recipient_name} ({s.recipient_wallet.slice(0, 6)}...{s.recipient_wallet.slice(-4)}) ·{" "}
                        {uiAmt} {s.token_symbol} · {s.frequency_label}
                      </p>
                      <p className="text-[11px] text-[#7D8596] mt-0.5">
                        Next: {new Date(s.next_execution_at).toLocaleString()} · Executed {s.total_executions}x
                      </p>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {s.status === "active" && (
                        <button
                          onClick={() => handleLifecycle(s, "pause_payment_schedule")}
                          className="p-2 rounded-lg border border-[#262E3D] text-[#C4CBD8] hover:text-amber-300"
                          title="Pause Schedule"
                        >
                          <PauseCircle className="h-4 w-4" />
                        </button>
                      )}
                      {s.status === "paused" && (
                        <button
                          onClick={() => handleLifecycle(s, "resume_payment_schedule")}
                          className="p-2 rounded-lg border border-[#262E3D] text-[#C4CBD8] hover:text-emerald-300"
                          title="Resume Schedule"
                        >
                          <PlayCircle className="h-4 w-4" />
                        </button>
                      )}
                      {(s.status === "active" || s.status === "paused") && (
                        <button
                          onClick={() => handleLifecycle(s, "cancel_payment_schedule")}
                          className="p-2 rounded-lg border border-[#262E3D] text-[#C4CBD8] hover:text-red-400"
                          title="Cancel Schedule"
                        >
                          <XCircle className="h-4 w-4" />
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
