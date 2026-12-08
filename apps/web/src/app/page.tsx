"use client";

import React from "react";
import Link from "next/link";
import { ShieldCheck, Repeat, Clock, ArrowUpRight, RefreshCw } from "lucide-react";
import { useWalletBalances } from "@/hooks/useWalletBalances";
import { useInheritancePlan } from "@/hooks/useInheritancePlan";

export default function OverviewPage() {
  const { sol, usdc, loading, error, refresh } = useWalletBalances();
  const { plan, loading: planLoading, refresh: refreshPlan } = useInheritancePlan("USDC");

  const vaultUsdc = plan ? Number(plan.liveVaultBalanceRaw) / 1_000_000 : 0;
  const nextDeadlineDate = plan
    ? new Date((plan.lastCheckIn + plan.checkInInterval) * 1000)
    : null;

  const handleSync = async () => {
    await Promise.all([refresh(), refreshPlan()]);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-white">Overview</h1>
          <p className="text-sm text-[#8B93A7]">
            Non-custodial vault telemetry and scheduled disbursements.
          </p>
        </div>
        <button
          onClick={handleSync}
          disabled={loading || planLoading}
          className="inline-flex items-center gap-2 px-3 py-2 rounded-lg border border-[#262E3D] bg-[#11151E] text-xs font-medium text-[#C4CBD8] hover:text-white disabled:opacity-50"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading || planLoading ? "animate-spin" : ""}`} />
          Sync On-Chain State
        </button>
      </div>

      {error && (
        <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-4 py-3 text-sm text-red-300">
          RPC Error: {error}
        </div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
          <p className="text-xs uppercase tracking-wider text-[#7D8596]">
            Connected Wallet (Liquid)
          </p>
          <p className="mt-2 text-2xl font-semibold text-white">
            {loading ? "—" : `${(usdc ?? 0).toLocaleString(undefined, { minimumFractionDigits: 2 })} USDC`}
          </p>
          <p className="mt-1 text-xs text-[#8B93A7]">
            {loading ? "Loading SOL..." : `${(sol ?? 0).toFixed(4)} SOL available for fees`}
          </p>
        </div>

        <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
          <p className="text-xs uppercase tracking-wider text-[#7D8596]">
            Inheritance Vault Balance
          </p>
          <p className="mt-2 text-2xl font-semibold text-white">
            {planLoading ? "—" : `${vaultUsdc.toLocaleString(undefined, { minimumFractionDigits: 2 })} USDC`}
          </p>
          <p className="mt-1 text-xs text-[#8B93A7]">
            {plan
              ? `${plan.beneficiaryCount} beneficiaries · ${(plan.totalAllocationBps / 100).toFixed(0)}% allocated`
              : "No on-chain inheritance vault initialized"}
          </p>
        </div>

        <div className="rounded-xl border border-[#1E2430] bg-[#11141B] p-5">
          <p className="text-xs uppercase tracking-wider text-[#7D8596]">
            Recurring Payment Vaults
          </p>
          <p className="mt-2 text-2xl font-semibold text-white">0.00 USDC</p>
          <p className="mt-1 text-xs text-[#8B93A7]">0 active schedules funded</p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white font-medium">
                <ShieldCheck className="h-5 w-5 text-emerald-400" />
                <h2>Inheritance Plan</h2>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-[#171C26] text-[#C4CBD8] border border-[#262E3D] capitalize">
                {plan ? plan.status.replace("_", " ") : "Not Configured"}
              </span>
            </div>
            {plan ? (
              <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div className="rounded-lg bg-[#0D1017] border border-[#1E2430] p-3">
                  <span className="text-[#7D8596] block">Last Check-In</span>
                  <span className="text-white font-medium mt-1 block">
                    {new Date(plan.lastCheckIn * 1000).toLocaleDateString()}
                  </span>
                </div>
                <div className="rounded-lg bg-[#0D1017] border border-[#1E2430] p-3">
                  <span className="text-[#7D8596] block">Next Deadline</span>
                  <span className="text-white font-medium mt-1 block">
                    {nextDeadlineDate?.toLocaleDateString()}
                  </span>
                </div>
              </div>
            ) : (
              <p className="mt-3 text-sm text-[#8B93A7]">
                Configure beneficiaries, check-in intervals, and a challenge grace period protected by an on-chain Solana PDA vault.
              </p>
            )}
          </div>
          <div className="mt-6 flex items-center gap-3">
            <Link
              href="/inheritance"
              className="px-4 py-2.5 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-sm font-semibold hover:bg-white transition-colors"
            >
              {plan ? "Open Vault & Check In" : "Initialize Inheritance Plan"}
            </Link>
          </div>
        </section>

        <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-white font-medium">
                <Repeat className="h-5 w-5 text-sky-400" />
                <h2>Recurring Payments</h2>
              </div>
              <span className="text-xs px-2.5 py-1 rounded-full bg-[#171C26] text-[#8B93A7] border border-[#262E3D]">
                0 Active
              </span>
            </div>
            <p className="mt-3 text-sm text-[#8B93A7]">
              Automate salaries, family allowances, and recurring vendor disbursements from dedicated on-chain payment vaults.
            </p>
          </div>
          <div className="mt-6 flex items-center gap-3">
            <Link
              href="/payments"
              className="px-4 py-2.5 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-sm font-semibold hover:bg-white transition-colors"
            >
              Create Payment Schedule
            </Link>
          </div>
        </section>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-white">Recent Activity</h3>
            <Link href="/transactions" className="text-xs text-[#8B93A7] hover:text-white inline-flex items-center gap-1">
              View All <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </div>
          <p className="text-sm text-[#7D8596] py-6 text-center">
            No vault transactions recorded yet on this wallet.
          </p>
        </section>

        <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6">
          <div className="flex items-center justify-between mb-4">
            <h3 className="text-sm font-medium text-white">Upcoming Payments</h3>
            <Clock className="h-4 w-4 text-[#7D8596]" />
          </div>
          <p className="text-sm text-[#7D8596] py-6 text-center">
            Scheduled disbursements will appear here chronologically once created.
          </p>
        </section>
      </div>
    </div>
  );
}
