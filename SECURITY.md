# Trust Fund — Security Architecture & Mainnet Readiness Checklist

## 1. Custody & Trust Boundaries
- **Smart Contract Custody:** All inheritance and recurring payment funds are held exclusively in SPL Token Accounts owned by Program Derived Addresses (PDAs) of `trust_fund`.
- **Zero Admin Backdoors:** There is no administrator key, fee-drain instruction, or emergency sweep instruction capable of moving user funds.
- **Zero-Custody Keeper:** The off-chain automation worker (`services/keeper`) holds only a small SOL balance for transaction gas fees. Every crank instruction (`begin_inactivity_verification`, `finalize_claim_eligibility`, `execute_scheduled_payment`) is independently validated on-chain against `Clock::get()`, stored recipient addresses, amounts, and vault balances.

## 2. Web & Vercel Hardening (Applied in Phase 3)
- **Patched Runtime:** Next.js `16.5.1` and React `19.3.1`.
- **Nonce-Based Content Security Policy:** `apps/web/src/proxy.ts` generates a per-request cryptographic nonce (`crypto.randomUUID()`), injects strict `script-src 'self' 'nonce-...' 'strict-dynamic'`, and removes `'unsafe-inline'` for scripts.
- **Distributed Rate Limiting:** `apps/web/src/lib/security/rateLimit.ts` protects `/api/auth/nonce`, `/api/auth/verify`, and write endpoints using Upstash Redis REST (with automatic local in-memory fallback).
- **Isolated Data Access Layer:** `server-only` guards on `src/lib/supabase/server.ts` and `src/lib/auth/session.ts`. Every API route verifies the `HttpOnly` SIWS JWT and checks resource ownership directly.
- **Client-Side Simulation:** All Solana transactions run `simulateBeforeSign()` before prompting the user's wallet for a signature.

## 3. Pre-Mainnet Checklist
1. **Independent Smart Contract Audit:** Engage a Solana security firm to audit `programs/trust_fund`.
2. **Stateful Fuzzing:** Run Trident fuzzing campaigns against both `inheritance.rs` and `payment.rs`.
3. **Program Upgrade Authority:** Transfer the Anchor program upgrade authority to a hardware-wallet multisig (e.g., Squads v4) with a timelock, or set `--final` once audited.
4. **Keeper Isolation:** Run `services/keeper` on a hardened Linux host (or isolated container) with zero inbound public ports and RPC/Supabase IP allowlisting.
