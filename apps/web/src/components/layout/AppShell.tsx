"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import {
  LayoutDashboard,
  ShieldCheck,
  Users,
  Repeat,
  History,
  ArrowLeftRight,
  Settings,
  Bell,
} from "lucide-react";
import { SOLANA_NETWORK } from "@/config/solana";

const NAV_ITEMS = [
  { href: "/", label: "Overview", icon: LayoutDashboard },
  { href: "/inheritance", label: "Inheritance", icon: ShieldCheck },
  { href: "/beneficiaries", label: "Beneficiaries", icon: Users },
  { href: "/payments", label: "Recurring Payments", icon: Repeat },
  { href: "/history", label: "Payment History", icon: History },
  { href: "/transactions", label: "Transactions", icon: ArrowLeftRight },
  { href: "/settings", label: "Settings", icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { connected } = useWallet();

  return (
    <div className="min-h-screen bg-[#090B0F] text-[#E6E9EF] flex">
      <aside className="hidden lg:flex w-64 flex-col border-r border-[#1E2430] bg-[#0D1017]">
        <div className="h-16 px-6 flex items-center border-b border-[#1E2430]">
          <Link href="/" className="flex items-center gap-2.5">
            <div className="h-7 w-7 rounded-md bg-[#E6E9EF] text-[#090B0F] flex items-center justify-center font-semibold text-sm">
              TF
            </div>
            <div>
              <span className="font-semibold tracking-tight text-sm block leading-none">
                TRUST FUND
              </span>
              <span className="text-[11px] text-[#7D8596]">
                Private Digital Custody
              </span>
            </div>
          </Link>
        </div>

        <nav className="flex-1 px-3 py-5 space-y-1">
          {NAV_ITEMS.map(({ href, label, icon: Icon }) => {
            const active = pathname === href;
            return (
              <Link
                key={href}
                href={href}
                className={`flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm transition-colors ${
                  active
                    ? "bg-[#171C26] text-white font-medium border border-[#262E3D]"
                    : "text-[#8B93A7] hover:text-[#E6E9EF] hover:bg-[#131720]"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{label}</span>
              </Link>
            );
          })}
        </nav>

        <div className="p-4 border-t border-[#1E2430] text-xs text-[#7D8596]">
          Your assets. Your legacy. Your control.
        </div>
      </aside>

      <div className="flex-1 flex flex-col min-w-0">
        <header className="h-16 px-4 lg:px-8 border-b border-[#1E2430] bg-[#0D1017]/80 backdrop-blur flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-medium bg-[#151A24] border border-[#262E3D] text-[#A8B1C2]">
              <span
                className={`h-1.5 w-1.5 rounded-full ${
                  SOLANA_NETWORK === "mainnet-beta" ? "bg-emerald-400" : "bg-amber-400"
                }`}
              />
              {SOLANA_NETWORK === "mainnet-beta" ? "Solana Mainnet" : "Solana Devnet"}
            </span>
          </div>

          <div className="flex items-center gap-3">
            <Link
              href="/settings"
              aria-label="Notifications"
              className="p-2 rounded-lg border border-[#1E2430] bg-[#11151E] text-[#8B93A7] hover:text-white transition-colors"
            >
              <Bell className="h-4 w-4" />
            </Link>
            <WalletMultiButton className="!bg-[#E6E9EF] !text-[#090B0F] !h-9 !rounded-lg !text-xs !font-semibold hover:!bg-white" />
          </div>
        </header>

        <main className="flex-1 p-4 lg:p-8 max-w-7xl w-full mx-auto">
          {!connected ? (
            <div className="mt-12 max-w-md mx-auto rounded-xl border border-[#1E2430] bg-[#11141B] p-8 text-center">
              <h1 className="text-lg font-semibold text-white">Connect Your Solana Wallet</h1>
              <p className="mt-2 text-sm text-[#8B93A7]">
                Connect a non-custodial wallet to inspect your on-chain inheritance vaults and automated payment schedules.
              </p>
              <div className="mt-6 flex justify-center">
                <WalletMultiButton className="!bg-[#E6E9EF] !text-[#090B0F] !rounded-lg !text-sm !font-semibold" />
              </div>
            </div>
          ) : (
            children
          )}
        </main>
      </div>
    </div>
  );
}
