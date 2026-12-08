import type { Metadata } from "next";
import "./globals.css";
import { SolanaProvider } from "@/components/providers/SolanaProvider";
import { AppShell } from "@/components/layout/AppShell";

export const metadata: Metadata = {
  title: "Trust Fund | Your assets. Your legacy. Your control.",
  description: "Non-custodial Solana inheritance vaults and automated recurring payments.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body>
        <SolanaProvider>
          <AppShell>{children}</AppShell>
        </SolanaProvider>
      </body>
    </html>
  );
}
