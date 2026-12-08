"use client";

import React, { useEffect, useState } from "react";
import { ExternalLink, History } from "lucide-react";
import { getExplorerUrl } from "@/config/solana";

interface ExecutionRow {
  id: string;
  recipient_wallet: string;
  amount_raw: string;
  token_symbol: string;
  tx_signature: string | null;
  status: string;
  executed_at: string;
  payment_schedules: {
    payment_name: string;
    recipient_name: string;
  };
}

export default function HistoryPage() {
  const [rows, setRows] = useState<ExecutionRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/history")
      .then((r) => (r.ok ? r.json() : { executions: [] }))
      .then((d) => setRows(d.executions ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Payment History</h1>
        <p className="text-sm text-[#8B93A7]">
          Verified on-chain recurring disbursements with direct Solana Explorer links.
        </p>
      </div>

      <div className="rounded-xl border border-[#1E2430] bg-[#11141B] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7D8596]">Loading payment ledger...</div>
        ) : rows.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <History className="h-6 w-6 text-[#7D8596] mx-auto" />
            <p className="text-sm text-[#C4CBD8]">No recurring payments executed yet.</p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#1E2430] bg-[#0D1017] text-xs uppercase text-[#7D8596]">
                <tr>
                  <th className="px-4 py-3">Schedule</th>
                  <th className="px-4 py-3">Recipient</th>
                  <th className="px-4 py-3">Amount</th>
                  <th className="px-4 py-3">Date</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3 text-right">Explorer</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#1E2430]">
                {rows.map((r) => {
                  const decimals = r.token_symbol === "USDC" ? 6 : 9;
                  const amt = Number(r.amount_raw) / Math.pow(10, decimals);
                  return (
                    <tr key={r.id} className="hover:bg-[#141923]">
                      <td className="px-4 py-3 font-medium text-white">
                        {r.payment_schedules?.payment_name}
                      </td>
                      <td className="px-4 py-3 text-[#C4CBD8]">
                        {r.payment_schedules?.recipient_name}{" "}
                        <span className="font-mono text-xs text-[#7D8596]">
                          ({r.recipient_wallet.slice(0, 5)}...{r.recipient_wallet.slice(-4)})
                        </span>
                      </td>
                      <td className="px-4 py-3 text-white">
                        {amt.toLocaleString()} {r.token_symbol}
                      </td>
                      <td className="px-4 py-3 text-xs text-[#8B93A7]">
                        {new Date(r.executed_at).toLocaleString()}
                      </td>
                      <td className="px-4 py-3">
                        <span className="text-xs px-2 py-0.5 rounded-full bg-[#171C26] border border-[#262E3D] capitalize">
                          {r.status}
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right">
                        {r.tx_signature ? (
                          <a
                            href={getExplorerUrl(r.tx_signature, "tx")}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-sky-400 hover:text-sky-300"
                          >
                            View <ExternalLink className="h-3 w-3" />
                          </a>
                        ) : (
                          <span className="text-xs text-[#7D8596]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
