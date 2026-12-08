"use client";

import React, { useEffect, useState } from "react";
import { useWallet } from "@solana/wallet-adapter-react";
import { ShieldCheck, Bell, KeyRound } from "lucide-react";
import { useSiwsAuth } from "@/hooks/useSiwsAuth";
import { SOLANA_NETWORK, TRUST_FUND_PROGRAM_ID } from "@/config/solana";

interface NotificationRow {
  id: string;
  category: string;
  title: string;
  body: string;
  read_at: string | null;
  created_at: string;
}

export default function SettingsPage() {
  const { publicKey } = useWallet();
  const { signIn, authenticating, authenticated, error } = useSiwsAuth();
  const [notifications, setNotifications] = useState<NotificationRow[]>([]);

  useEffect(() => {
    fetch("/api/notifications")
      .then((r) => (r.ok ? r.json() : { notifications: [] }))
      .then((d) => setNotifications(d.notifications ?? []));
  }, [authenticated]);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Settings &amp; Security</h1>
        <p className="text-sm text-[#8B93A7]">
          Verify wallet ownership via Sign-In With Solana (SIWS) and review security notifications.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4">
          <div className="flex items-center gap-2 text-white font-medium">
            <KeyRound className="h-4 w-4 text-emerald-400" />
            <h2>Wallet Signature Session (SIWS)</h2>
          </div>
          <p className="text-xs text-[#8B93A7]">
            Sign an off-chain challenge message to authenticate your HttpOnly session for synced payment schedules, beneficiary labels, and notifications. No gas fee or private key export required.
          </p>
          {error && (
            <div className="rounded-lg border border-red-900/60 bg-red-950/30 px-3 py-2 text-xs text-red-300">
              {error}
            </div>
          )}
          <div className="flex items-center justify-between pt-2">
            <span className="text-xs font-mono text-[#7D8596]">
              {publicKey ? `${publicKey.toBase58().slice(0, 8)}...${publicKey.toBase58().slice(-8)}` : "Not connected"}
            </span>
            <button
              onClick={signIn}
              disabled={authenticating || !publicKey}
              className="px-4 py-2 rounded-lg bg-[#E6E9EF] text-[#090B0F] text-xs font-semibold hover:bg-white disabled:opacity-50"
            >
              {authenticated ? "Session Verified" : authenticating ? "Awaiting Signature..." : "Sign In With Solana"}
            </button>
          </div>
        </section>

        <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-3">
          <div className="flex items-center gap-2 text-white font-medium">
            <ShieldCheck className="h-4 w-4 text-sky-400" />
            <h2>Network &amp; Program Telemetry</h2>
          </div>
          <div className="text-xs space-y-2 text-[#8B93A7]">
            <div className="flex justify-between">
              <span>Active Cluster</span>
              <span className="text-white font-medium">{SOLANA_NETWORK}</span>
            </div>
            <div className="flex justify-between">
              <span>Program ID</span>
              <span className="font-mono text-white">
                {TRUST_FUND_PROGRAM_ID.toBase58().slice(0, 12)}...
              </span>
            </div>
            <div className="flex justify-between">
              <span>Custody Model</span>
              <span className="text-emerald-400">Non-Custodial PDA Vaults</span>
            </div>
          </div>
        </section>
      </div>

      <section className="rounded-xl border border-[#1E2430] bg-[#11141B] p-6 space-y-4">
        <div className="flex items-center gap-2 text-white font-medium">
          <Bell className="h-4 w-4 text-amber-400" />
          <h2>Notifications Inbox</h2>
        </div>
        {notifications.length === 0 ? (
          <p className="text-sm text-[#7D8596] py-6 text-center">
            No notifications yet. Check-in reminders, grace period alerts, and payment updates appear here.
          </p>
        ) : (
          <div className="divide-y divide-[#1E2430]">
            {notifications.map((n) => (
              <div key={n.id} className="py-3">
                <p className="text-sm font-medium text-white">{n.title}</p>
                <p className="text-xs text-[#8B93A7] mt-0.5">{n.body}</p>
                <p className="text-[11px] text-[#7D8596] mt-1">
                  {new Date(n.created_at).toLocaleString()}
                </p>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
