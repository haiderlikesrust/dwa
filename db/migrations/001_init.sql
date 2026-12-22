-- ECHO — PostgreSQL schema (bot writes, Next.js reads via server-only DATABASE_URL)

create extension if not exists "pgcrypto";

do $enum$ begin
create type deploy_status as enum (
  'detected',
  'cloning',
  'cloned',
  'fee_mirror_pending',
  'fee_mirrored',
  'dry_run',
  'failed',
  'skipped'
);
exception when duplicate_object then null;
end $enum$;

create table if not exists deploys (
  id uuid primary key default gen_random_uuid(),
  bwam_signature text not null,
  bwam_mint text not null,
  our_mint text,
  our_signature text,
  name text not null,
  symbol text not null,
  uri text not null,
  dev_buy_lamports bigint not null default 0,
  slot_delta int,
  detect_to_send_ms int,
  status deploy_status not null default 'detected',
  error text,
  created_at timestamptz not null default now()
);

create index if not exists deploys_created_at_idx on deploys (created_at desc);
create index if not exists deploys_bwam_signature_idx on deploys (bwam_signature);

create table if not exists positions (
  id uuid primary key default gen_random_uuid(),
  mint text not null unique,
  bonding_curve text,
  token_amount text not null,
  cost_basis_lamports bigint not null,
  remaining_percent numeric not null default 100,
  ladder_step_index int not null default 0,
  is_complete boolean not null default false,
  realized_profit_lamports bigint not null default 0,
  updated_at timestamptz not null default now()
);

create table if not exists sells (
  id uuid primary key default gen_random_uuid(),
  mint text not null,
  ladder_step int not null,
  token_amount text not null,
  sol_received_lamports bigint not null,
  signature text,
  created_at timestamptz not null default now()
);

create table if not exists burns (
  id uuid primary key default gen_random_uuid(),
  mint text not null,
  lamports_spent bigint not null,
  tokens_burned text not null,
  signature text,
  created_at timestamptz not null default now()
);

create table if not exists treasury_snapshots (
  id uuid primary key default gen_random_uuid(),
  balance_lamports bigint not null,
  retainer_lamports bigint not null,
  available_for_dev_buy_lamports bigint not null,
  daily_spent_lamports bigint not null,
  recorded_at timestamptz not null default now()
);

create index if not exists treasury_snapshots_recorded_at_idx on treasury_snapshots (recorded_at desc);

create table if not exists settings (
  key text primary key,
  value jsonb not null,
  updated_at timestamptz not null default now()
);