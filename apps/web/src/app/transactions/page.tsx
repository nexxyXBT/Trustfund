"use client";

import React, { useEffect, useState } from "react";
import { ArrowLeftRight, ExternalLink } from "lucide-react";
import { getExplorerUrl } from "@/config/solana";

interface ActivityRow {
  id: string;
  event_type: string;
  title: string;
  amount_display: string | null;
  token_symbol: string | null;
  tx_signature: string | null;
  status: string;
  created_at: string;
}

export default function TransactionsPage() {
  const [events, setEvents] = useState<ActivityRow[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/transactions")
      .then((r) => (r.ok ? r.json() : { events: [] }))
      .then((d) => setEvents(d.events ?? []))
      .finally(() => setLoading(false));
  }, []);

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-white">Transactions</h1>
        <p className="text-sm text-[#8B93A7]">
          Complete on-chain activity ledger across inheritance vaults and recurring payment schedules.
        </p>
      </div>

      <div className="rounded-xl border border-[#1E2430] bg-[#11141B] overflow-hidden">
        {loading ? (
          <div className="p-8 text-center text-sm text-[#7D8596]">Loading transactions...</div>
        ) : events.length === 0 ? (
          <div className="p-10 text-center space-y-2">
            <ArrowLeftRight className="h-6 w-6 text-[#7D8596] mx-auto" />
            <p className="text-sm text-[#C4CBD8]">No indexed transactions yet for this wallet.</p>
          </div>
        ) : (
          <div className="divide-y divide-[#1E2430]">
            {events.map((ev) => (
              <div key={ev.id} className="px-5 py-4 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-medium text-white">{ev.title}</p>
                  <p className="text-xs text-[#7D8596]">
                    {new Date(ev.created_at).toLocaleString()} · {ev.event_type.replace("_", " ")}
                  </p>
                </div>
                <div className="flex items-center gap-4">
                  <span className="text-xs px-2 py-0.5 rounded-full bg-[#171C26] border border-[#262E3D] capitalize">
                    {ev.status}
                  </span>
                  {ev.tx_signature && (
                    <a
                      href={getExplorerUrl(ev.tx_signature, "tx")}
                      target="_blank"
                      rel="noreferrer"
                      className="text-xs text-sky-400 hover:text-sky-300 inline-flex items-center gap-1"
                    >
                      Explorer <ExternalLink className="h-3 w-3" />
                    </a>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
