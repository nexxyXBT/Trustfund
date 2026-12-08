-- Trust Fund Initial Schema
-- On-chain Solana PDA state is ALWAYS the source of truth for balances,
-- allocations, claim eligibility, and payment execution authority.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE public.users (
  wallet_address TEXT PRIMARY KEY,
  display_name TEXT,
  email TEXT,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  notification_preferences JSONB NOT NULL DEFAULT '{"in_app": true, "email": false}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.auth_nonces (
  nonce TEXT PRIMARY KEY,
  wallet_address TEXT NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TYPE public.inheritance_status AS ENUM (
  'active',
  'paused',
  'pending_verification',
  'claimable',
  'completed'
);

CREATE TABLE public.inheritance_plans (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_pda TEXT NOT NULL UNIQUE,
  vault_pda TEXT NOT NULL UNIQUE,
  owner_wallet TEXT NOT NULL REFERENCES public.users(wallet_address) ON DELETE CASCADE,
  plan_name TEXT NOT NULL DEFAULT 'Primary Legacy Vault',
  token_mint TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  check_in_interval_seconds BIGINT NOT NULL,
  grace_period_seconds BIGINT NOT NULL,
  last_check_in_at TIMESTAMPTZ NOT NULL,
  next_check_in_deadline TIMESTAMPTZ NOT NULL,
  verification_started_at TIMESTAMPTZ,
  claimable_at TIMESTAMPTZ,
  status public.inheritance_status NOT NULL DEFAULT 'active',
  last_reminder_sent_at TIMESTAMPTZ,
  reminder_count INT NOT NULL DEFAULT 0,
  network TEXT NOT NULL DEFAULT 'devnet',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.beneficiaries (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  plan_id UUID NOT NULL REFERENCES public.inheritance_plans(id) ON DELETE CASCADE,
  beneficiary_pda TEXT NOT NULL UNIQUE,
  beneficiary_wallet TEXT NOT NULL,
  label TEXT NOT NULL,
  relationship TEXT,
  contact_email TEXT,
  allocation_bps INT NOT NULL CHECK (allocation_bps > 0 AND allocation_bps <= 10000),
  has_claimed BOOLEAN NOT NULL DEFAULT FALSE,
  claimed_tx_signature TEXT,
  claimed_at TIMESTAMPTZ,
  notified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(plan_id, beneficiary_wallet)
);

CREATE TYPE public.payment_status AS ENUM (
  'active',
  'paused',
  'cancelled',
  'completed'
);

CREATE TABLE public.payment_schedules (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_pda TEXT NOT NULL UNIQUE,
  vault_pda TEXT NOT NULL UNIQUE,
  schedule_id_u64 BIGINT NOT NULL DEFAULT 0,
  owner_wallet TEXT NOT NULL REFERENCES public.users(wallet_address) ON DELETE CASCADE,
  payment_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  recipient_wallet TEXT NOT NULL,
  token_mint TEXT NOT NULL,
  token_symbol TEXT NOT NULL,
  amount_raw NUMERIC(30, 0) NOT NULL CHECK (amount_raw > 0),
  interval_seconds BIGINT NOT NULL CHECK (interval_seconds >= 60),
  frequency_label TEXT NOT NULL,
  start_at TIMESTAMPTZ NOT NULL,
  end_at TIMESTAMPTZ,
  next_execution_at TIMESTAMPTZ NOT NULL,
  total_executions INT NOT NULL DEFAULT 0,
  status public.payment_status NOT NULL DEFAULT 'active',
  network TEXT NOT NULL DEFAULT 'devnet',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TYPE public.tx_status AS ENUM ('pending', 'confirmed', 'finalized', 'failed');

CREATE TABLE public.payment_executions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id UUID NOT NULL REFERENCES public.payment_schedules(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL UNIQUE,
  execution_index INT NOT NULL,
  recipient_wallet TEXT NOT NULL,
  amount_raw NUMERIC(30, 0) NOT NULL,
  token_symbol TEXT NOT NULL,
  tx_signature TEXT UNIQUE,
  status public.tx_status NOT NULL DEFAULT 'pending',
  error_message TEXT,
  attempt_count INT NOT NULL DEFAULT 1,
  executed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at TIMESTAMPTZ
);

CREATE TABLE public.activity_events (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  wallet_address TEXT NOT NULL,
  event_type TEXT NOT NULL,
  title TEXT NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  amount_display TEXT,
  token_symbol TEXT,
  tx_signature TEXT,
  status public.tx_status NOT NULL DEFAULT 'confirmed',
  network TEXT NOT NULL DEFAULT 'devnet',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient_wallet TEXT NOT NULL,
  channel TEXT NOT NULL DEFAULT 'in_app',
  category TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  action_url TEXT,
  read_at TIMESTAMPTZ,
  delivered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_inheritance_owner ON public.inheritance_plans(owner_wallet);
CREATE INDEX idx_inheritance_deadline ON public.inheritance_plans(status, next_check_in_deadline);
CREATE INDEX idx_beneficiaries_wallet ON public.beneficiaries(beneficiary_wallet);
CREATE INDEX idx_payments_owner ON public.payment_schedules(owner_wallet);
CREATE INDEX idx_payments_due ON public.payment_schedules(status, next_execution_at);
CREATE INDEX idx_activity_wallet_time ON public.activity_events(wallet_address, created_at DESC);
CREATE INDEX idx_notifications_wallet ON public.notifications(recipient_wallet, read_at);

ALTER TABLE public.users ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inheritance_plans ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.beneficiaries ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_schedules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payment_executions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Users manage own profile" ON public.users
  FOR ALL USING (wallet_address = (auth.jwt() ->> 'wallet_address'));

CREATE POLICY "Owners view and update own inheritance plans" ON public.inheritance_plans
  FOR ALL USING (owner_wallet = (auth.jwt() ->> 'wallet_address'));

CREATE POLICY "Beneficiaries view claimable plans" ON public.inheritance_plans
  FOR SELECT USING (
    status IN ('claimable', 'completed') AND
    EXISTS (
      SELECT 1 FROM public.beneficiaries b
      WHERE b.plan_id = inheritance_plans.id
        AND b.beneficiary_wallet = (auth.jwt() ->> 'wallet_address')
    )
  );

CREATE POLICY "Owners and designated beneficiaries view beneficiary rows" ON public.beneficiaries
  FOR SELECT USING (
    beneficiary_wallet = (auth.jwt() ->> 'wallet_address') OR
    EXISTS (
      SELECT 1 FROM public.inheritance_plans p
      WHERE p.id = beneficiaries.plan_id
        AND p.owner_wallet = (auth.jwt() ->> 'wallet_address')
    )
  );

CREATE POLICY "Owners manage own payment schedules" ON public.payment_schedules
  FOR ALL USING (owner_wallet = (auth.jwt() ->> 'wallet_address'));

CREATE POLICY "Owners view own payment executions" ON public.payment_executions
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.payment_schedules s
      WHERE s.id = payment_executions.schedule_id
        AND s.owner_wallet = (auth.jwt() ->> 'wallet_address')
    )
  );

CREATE POLICY "Users view own activity" ON public.activity_events
  FOR SELECT USING (wallet_address = (auth.jwt() ->> 'wallet_address'));

CREATE POLICY "Users manage own notifications" ON public.notifications
  FOR ALL USING (recipient_wallet = (auth.jwt() ->> 'wallet_address'));
