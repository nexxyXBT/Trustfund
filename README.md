# Trust Fund — Phase 3 Complete (Inheritance + Recurring Payments + Security Patches)

> **Your assets. Your legacy. Your control.**

Solana-based non-custodial crypto inheritance and automated recurring payment platform.

## Architecture Overview
- **`programs/trust_fund/`** — Anchor Rust smart contract (20 instructions total: 12 Inheritance + 8 Recurring Payments) and TypeScript test suites (`inheritance.spec.ts`, `payments.spec.ts`).
- **`apps/web/`** — Vercel-hardened Next.js 16.5.1 / React 19.3.1 / Tailwind CSS 4 web application with Wallet Adapter, SIWS auth, nonce-based CSP, Upstash rate limiting, real Borsh/Anchor transaction builders, and all 7 functional pages.
- **`services/keeper/`** — Idempotent Node/TypeScript automation worker for check-in monitoring, inactivity verification cranking, recurring payment execution, transaction confirmation tracking, and multi-channel notifications.
- **`supabase/migrations/`** — PostgreSQL schema, Row Level Security (RLS), and keeper idempotency/lock migrations.

## Quick Start

### 1. Build & Test the Solana Program
```bash
cd programs/trust_fund
anchor build
anchor test
```

### 2. Deploy to Solana Devnet
```bash
solana config set --url devnet
anchor deploy --provider.cluster devnet
# Copy the deployed Program ID into apps/web/.env.local -> NEXT_PUBLIC_TRUST_FUND_PROGRAM_ID
```

### 3. Apply Supabase Migrations
```bash
supabase db push
```

### 4. Run the Web Application (Vercel-Ready)
```bash
cp .env.example apps/web/.env.local
# Populate Supabase, Helius Devnet RPC, AUTH_JWT_SECRET, and PROGRAM_ID
cd apps/web
npm install
npm run typecheck
npm run build
npm run dev
```

### 5. Run the Automation Keeper
```bash
cd services/keeper
npm install
npm run build
npm start
```

## Switching from Devnet to Mainnet
No code changes required. Update environment variables:
- `NEXT_PUBLIC_SOLANA_NETWORK=mainnet-beta`
- `NEXT_PUBLIC_SOLANA_RPC_URL=https://mainnet.helius-rpc.com/?api-key=...`
- `NEXT_PUBLIC_TRUST_FUND_PROGRAM_ID=<mainnet_program_id>`
- `KEEPER_RPC_URL=https://mainnet.helius-rpc.com/?api-key=...`
