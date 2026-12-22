-- Reporting fields are nullable because older sales have no recorded basis.
ALTER TABLE sells ADD COLUMN IF NOT EXISTS basis_lamports bigint;
ALTER TABLE sells ADD COLUMN IF NOT EXISTS remaining_percent numeric;
CREATE INDEX IF NOT EXISTS sells_created_at_idx ON sells(created_at DESC);
CREATE INDEX IF NOT EXISTS sells_signature_idx ON sells(signature);
CREATE INDEX IF NOT EXISTS deploys_our_mint_idx ON deploys(our_mint) WHERE our_mint IS NOT NULL;

ALTER TABLE burns ADD COLUMN IF NOT EXISTS mint_decimals smallint;
ALTER TABLE burns ADD COLUMN IF NOT EXISTS launch_supply numeric(40,0);
CREATE INDEX IF NOT EXISTS burns_signature_idx ON burns(signature);
