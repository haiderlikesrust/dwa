-- Separate observer evidence from DWAM's own positions and treasury.
CREATE TABLE IF NOT EXISTS bwam_trades (
  wallet text NOT NULL,
  signature text NOT NULL,
  mint text NOT NULL,
  slot bigint NOT NULL,
  chain_time timestamptz NOT NULL,
  before_tokens numeric(40,0) NOT NULL,
  after_tokens numeric(40,0) NOT NULL,
  net_lamports bigint NOT NULL,
  PRIMARY KEY (wallet, signature)
);
CREATE INDEX IF NOT EXISTS bwam_trades_by_asset ON bwam_trades(wallet, mint, slot);
CREATE INDEX IF NOT EXISTS bwam_trades_by_time ON bwam_trades(wallet, chain_time);
CREATE INDEX IF NOT EXISTS deploys_detected_mint ON deploys(bwam_mint) WHERE status='detected';
