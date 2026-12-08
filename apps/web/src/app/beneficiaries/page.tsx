"use client";

import React, { useState } from "react";
import { PublicKey } from "@solana/web3.js";
import { Users, ShieldAlert, Plus, Trash2, CheckCircle2 } from "lucide-react";

interface BeneficiaryDraft {
  id: string;
  label: string;
  wallet: string;
  percent: number;
}

export default function BeneficiariesPage() {
  const [activeTab, setActiveTab] = useState<"manage" | "claims">("manage");
  const [beneficiaries, setBeneficiaries] = useState<BeneficiaryDraft[]>([]);
  const [label, setLabel] = useState("");
  const [wallet, setWallet] = useState("");
  const [percent, setPercent] = useState("25");
  const [formError, setFormError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const totalPercent = beneficiaries.reduce((sum, b) => sum + b.percent, 0);
  const remainingPercent = Math.max(0, 100 - totalPercent);

  const handleAdd = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    setNotice(null);

    try {
      new PublicKey(wallet.trim());
    } catch {
      setFormError("Enter a valid Solana wallet public key.");
      return;
    }

    const pct = Number(percent);
    if (!Number.isFinite(pct) || pct <= 0 || pct > 100) {
      setFormError("Allocation percentage must be between 1% and 100%.");
      return;
    }
    if (totalPercent + pct > 100) {
      setFormError(`Total allocations cannot exceed 100%. Remaining available: ${remainingPercent}%.`);
      return;
    }
    if (beneficiaries.some((b) => b.wallet === wallet.trim())) {
      setFormError("This wallet is already listed as a beneficiary.");
      return;
    }

    setBeneficiaries((prev) => [
      ...prev,
      {
        id: crypto.randomUUID(),
        label: label.trim() || "Beneficiary",
        wallet: wallet.trim(),
        percent: pct,
      },
    ]);
    setLabel("");
    setWallet("");
    setPercent(String(Math.min(25, Math.max(1, 100 - (totalPercent + pct)))));
    setNotice("Beneficiary staged. Sign add_beneficiary on-chain once your Devnet vault is initialized.");
  };

  const handleRemove = (id: string) => {
    setBeneficiaries((prev) => prev.filter((b) => b.id !== id));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">
            Beneficiaries &amp; Claims
          </h1>
          <p className="text-sm text-[#8B93A7]">
            Designate inheritance recipients or claim an eligible legacy vault.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-[#1E2430] bg-[#0D1017] p-1">
          <button
            onClick={() => setActiveTab("manage")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === "manage" ? "bg-[#171C26] text-white" : "text-[#8B93A7] hover:text-white"
            }`}
          >
            Manage Beneficiaries
          </button>
          <button
            onClick={() => setActiveTab("claims")}
            className={`px-3.5 py-1.5 rounded-md text-xs font-medium transition-colors ${
              activeTab === "claims" ? "bg-[#171C26] text-white" : "text-[#8B93A7] hover:text-white"
            }`}
          >
            Beneficiary Claim Portal
          </button>
        </div>
      </div>

      {activeTab === "manage" ? (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <form
            onSubmit={handleAdd}
            className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4"
          >
            <div className="flex items-center gap-2 text-white font-medium">
              <Plus className="h-4 w-4 text-emerald-400" />
              <h2>Add Beneficiary</h2>
            </div>

            {formError && (
              <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-3 py-2 text-xs text-red-300">
                {formError}
              </div>
            )}
            {notice && (
              <div className="rounded-lg border border-emerald-900/60 bg-emerald-950/30 px-3 py-2 text-xs text-emerald-300">
                {notice}
              </div>
            )}

            <div className="space-y-1.5">
              <label className="text-xs text-[#8B93A7]">Name / Label</label>
              <input
                type="text"
                required
                placeholder="e.g. Spouse, Sibling, Estate Trust"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#8B93A7]">Solana Wallet Address</label>
              <input
                type="text"
                required
                placeholder="Base58 public key"
                value={wallet}
                onChange={(e) => setWallet(e.target.value)}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm font-mono text-white"
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-xs text-[#8B93A7]">
                Allocation Percentage (Remaining: {remainingPercent}%)
              </label>
              <input
                type="number"
                min={1}
                max={remainingPercent || 1}
                required
                value={percent}
                onChange={(e) => setPercent(e.target.value)}
                className="w-full rounded-lg border border-[#262E3D] bg-[#090B0F] px-3 py-2 text-sm text-white"
              />
            </div>

            <button
              type="submit"
              disabled={remainingPercent === 0}
              className="w-full py-2.5 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-sm font-semibold hover:bg-white disabled:opacity-50"
            >
              Add Beneficiary
            </button>
          </form>

          <div className="lg:col-span-2 rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white font-medium">
                <Users className="h-4 w-4 text-sky-400" />
                <h2>Configured Allocations</h2>
              </div>
              <span className="text-xs font-medium text-[#C4CBD8]">
                {totalPercent}% / 100% Allocated
              </span>
            </div>

            <div className="h-2 w-full rounded-full bg-[#090B0F] overflow-hidden border border-[#1E2430]">
              <div
                className="h-full bg-emerald-400 transition-all"
                style={{ width: `${Math.min(100, totalPercent)}%` }}
              />
            </div>

            {beneficiaries.length === 0 ? (
              <div className="py-10 text-center text-sm text-[#7D8596]">
                No beneficiaries added yet. Total allocations are strictly enforced on-chain to never exceed 100%.
              </div>
            ) : (
              <div className="divide-y divide-[#1E2430]">
                {beneficiaries.map((b) => (
                  <div key={b.id} className="py-3.5 flex items-center justify-between gap-4">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-white">{b.label}</p>
                      <p className="text-xs font-mono text-[#7D8596] truncate">{b.wallet}</p>
                    </div>
                    <div className="flex items-center gap-4 shrink-0">
                      <span className="px-2.5 py-1 rounded-md bg-[#171C26] border border-[#262E3D] text-xs font-semibold text-white">
                        {b.percent}%
                      </span>
                      <button
                        onClick={() => handleRemove(b.id)}
                        aria-label="Remove beneficiary"
                        className="p-1.5 rounded-md text-[#8B93A7] hover:text-red-400 hover:bg-red-950/30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      ) : (
        /* BENEFICIARY CLAIM PORTAL */
        <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4">
          <div className="flex items-center gap-2 text-white font-medium">
            <CheckCircle2 className="h-5 w-5 text-emerald-400" />
            <h2>Pending Inheritance Claims for Connected Wallet</h2>
          </div>
          <p className="text-sm text-[#8B93A7]">
            When an inheritance plan completes its inactivity period and grace period, designated beneficiaries can verify eligibility and submit an on-chain <code className="text-xs text-[#C4CBD8]">claim_inheritance</code> transaction here.
          </p>
          <div className="rounded-lg border border-[#262E3D] bg-[#0D1017] p-6 text-center space-y-2">
            <ShieldAlert className="h-6 w-6 text-[#7D8596] mx-auto" />
            <p className="text-sm text-[#C4CBD8]">No claimable inheritance vaults found for this wallet.</p>
            <p className="text-xs text-[#7D8596]">
              Smart contract verification independently checks beneficiary authorization, claim status, and double-claim protection.
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
