create table accounts (
  id bigint generated always as identity primary key,
  role text not null check (role in ('user', 'admin')),
  name text not null,
  username text, -- only the first admin has one, from .env
  email text,
  state text not null default 'active' check (state in ('active', 'disabled')),
  password_hash text,
  password_is_temporary boolean not null default false,
  temporary_until timestamptz, -- a temporary password stops working then
  checks_email boolean not null default false, -- a password is changed only through a link sent by email
  authenticator_secret text, -- encrypted, because it is needed again
  new_authenticator_secret text, -- until a first code proves that the app has it
  authenticator_required boolean not null default false,
  authenticator_last_step bigint not null default 0, -- so that each code works once
  holds_moved_data boolean not null default false, -- made for the data from before there were accounts
  created_at timestamptz not null default now(),
  signed_in_at timestamptz,
  unique (id, role)
);
create unique index accounts_email on accounts (lower(email));
create unique index accounts_username on accounts (lower(username));

create table sessions (
  id bigint generated always as identity primary key,
  account_id bigint not null references accounts(id) on delete cascade,
  token_hash text not null unique,
  kind text not null check (kind in ('dashboard', 'extension')),
  needs_code boolean not null default false, -- the password was right, but the authenticator code is still missing
  created_at timestamptz not null default now(),
  used_at timestamptz not null default now()
);
create index sessions_account on sessions (account_id);

create table one_time_links (
  id bigint generated always as identity primary key,
  account_id bigint not null references accounts(id) on delete cascade,
  token_hash text not null unique,
  expires_at timestamptz not null,
  used_at timestamptz
);
create index one_time_links_account on one_time_links (account_id);

create table extension_codes (
  account_id bigint primary key references accounts(id) on delete cascade, -- a new code replaces the earlier one
  code_hash text not null unique,
  expires_at timestamptz not null
);

-- Who did what. Kept in the database, because it must not expire with the logs. Holds no passwords, keys or personal content.
create table activity (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null,
  account_id bigint references accounts(id) on delete set null, -- who did it, if known
  about_id bigint references accounts(id) on delete set null, -- whose account it concerns
  detail text not null default ''
);
create index activity_at on activity (at desc);
