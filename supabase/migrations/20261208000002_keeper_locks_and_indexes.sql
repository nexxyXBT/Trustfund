-- Phase 3: Keeper idempotency locks & pending transaction confirmation tracking

CREATE TABLE IF NOT EXISTS public.keeper_locks (
  lock_key TEXT PRIMARY KEY,
  holder_id TEXT NOT NULL,
  acquired_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_keeper_locks_expires ON public.keeper_locks(expires_at);
CREATE INDEX IF NOT EXISTS idx_executions_pending ON public.payment_executions(status, executed_at)
  WHERE status = 'pending';

-- Restrict keeper_locks strictly to service_role (RLS enabled, no public policies)
ALTER TABLE public.keeper_locks ENABLE ROW LEVEL SECURITY;

-- Periodic cleanup helper for expired SIWS nonces
CREATE OR REPLACE FUNCTION public.purge_expired_auth_nonces()
RETURNS INTEGER
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  deleted_count INTEGER;
BEGIN
  DELETE FROM public.auth_nonces
  WHERE expires_at < NOW() - INTERVAL '1 hour';
  GET DIAGNOSTICS deleted_count = ROW_COUNT;
  RETURN deleted_count;
END;
$$;
