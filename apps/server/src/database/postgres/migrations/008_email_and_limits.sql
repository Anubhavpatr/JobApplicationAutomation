-- The mail server entered on the admin page. One row at most.
create table email_settings (
  id boolean primary key default true check (id),
  value jsonb not null,
  encrypted_password text,
  updated_at timestamptz not null default now()
);

-- Counted here and not in the cache, so that emptying the cache gives nobody new attempts. Holds only hashes.
create table sign_in_attempts (
  key text primary key, -- what is attempted, by which account name and from which address
  name_hash text not null, -- the account name alone, so that setting a new password can forget them all
  count int not null default 0,
  since timestamptz not null default now(),
  blocked_until timestamptz,
  last_at timestamptz not null default now()
);
create index sign_in_attempts_name on sign_in_attempts (name_hash);

-- With an address, the link confirms that address. Without one, it sets a password.
alter table one_time_links add column new_email text;
