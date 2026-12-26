-- Keys of the admin, for everyone without an own key. One in .env is used only while none is saved here.
create table shared_ai_keys (
  provider text primary key,
  encrypted_key text not null,
  updated_at timestamptz not null default now()
);

-- The models that are chosen from, the most capable first. Prices are in US dollars per million tokens.
create table ai_models (
  provider text not null,
  model text not null,
  position int not null,
  input_price numeric not null check (input_price >= 0),
  cached_price numeric not null check (cached_price >= 0),
  output_price numeric not null check (output_price >= 0),
  primary key (provider, model)
);

-- What was last seen of each provider, with a user's own key or with the shared one (no user).
create table provider_status (
  provider text not null,
  user_id bigint references accounts(id) on delete cascade,
  state text not null check (state in ('working', 'limited', 'failing')),
  reason text,
  problem text,
  failures int not null default 0,
  rest_until timestamptz,
  offered jsonb not null default '[]',
  checked_at timestamptz not null default now(),
  unique nulls not distinct (provider, user_id)
);

-- One record per AI request, without what was asked or answered. The cost is in millionths of a US dollar.
create table ai_use (
  id bigint generated always as identity primary key,
  user_id bigint not null references accounts(id) on delete cascade,
  application_id bigint references applications(id) on delete set null,
  purpose text not null,
  provider text not null,
  model text not null,
  own_key boolean not null,
  outcome text not null,
  switched boolean not null default false,
  reused boolean not null default false,
  input_tokens int not null default 0,
  cached_tokens int not null default 0,
  output_tokens int not null default 0,
  cost bigint not null default 0,
  -- Which untrusted text looked like orders to an AI, for example "job advert".
  suspicious text[] not null default '{}',
  at timestamptz not null default now()
);
create index ai_use_by_user on ai_use(user_id, at desc);
create index ai_use_by_application on ai_use(application_id) where application_id is not null;
