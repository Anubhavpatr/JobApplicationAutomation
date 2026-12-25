-- One row each: this is a single-user system.
create table settings (
  id boolean primary key default true check (id),
  value jsonb not null,
  updated_at timestamptz not null default now()
);

create table provider_keys (
  provider text primary key,
  encrypted_key text not null,
  updated_at timestamptz not null default now()
);

create table profile (
  id boolean primary key default true check (id),
  facts jsonb not null,
  resume jsonb not null,
  updated_at timestamptz not null default now()
);
