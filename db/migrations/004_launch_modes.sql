ALTER TABLE deploys ADD COLUMN IF NOT EXISTS launch_flags jsonb;

-- A queue entry never instructs the worker to mint a new token or retry a buy.
CREATE TABLE IF NOT EXISTS fee_mirrors (
  mint text PRIMARY KEY,
  source_mint text NOT NULL,
  source_wallet text NOT NULL,
  treasury text NOT NULL,
  state text NOT NULL DEFAULT 'pending' CHECK (state IN ('pending','verified','review')),
  attempts integer NOT NULL DEFAULT 0,
  next_check timestamptz NOT NULL DEFAULT now(),
  signature text,
  valid_until bigint,
  updated_at timestamptz NOT NULL DEFAULT now(),
  CHECK ((signature IS NULL) = (valid_until IS NULL))
);
CREATE INDEX IF NOT EXISTS fee_mirrors_due ON fee_mirrors(treasury,source_wallet,next_check)
  WHERE state='pending';
