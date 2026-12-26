-- Allowances are in millionths of a US dollar of AI cost, as in ai_use. Prices are in Australian cents a month.
create table plans (
  id bigint generated always as identity primary key,
  name text not null,
  price int not null check (price >= 100),
  allowance bigint not null check (allowance >= 0),
  offered boolean not null default false, -- the admin offers a plan once its price and allowance are decided
  stripe_product text
);
insert into plans(name, price, allowance) values ('Light', 1500, 5000000), ('Standard', 3000, 11000000), ('Plus', 6000, 24000000);

-- A price at Stripe never changes. Subscriptions keep theirs, and its allowance, when the plan changes.
create table plan_prices (
  stripe_price text primary key,
  plan_id bigint not null references plans(id),
  price int not null,
  allowance bigint not null
);

create table subscriptions (
  user_id bigint primary key references accounts(id) on delete cascade,
  plan_id bigint references plans(id),
  given boolean not null default false, -- by the admin, without payment
  stripe_customer text unique,
  stripe_subscription text,
  status text not null default 'none' check (status in ('none', 'active', 'unpaid', 'ended')),
  ends_at timestamptz, -- set if it was cancelled
  next_plan_id bigint references plans(id), -- from the end of the month
  read_at timestamptz -- when Stripe was asked. An older answer never replaces a newer one
);

-- What a user may spend: the free trial once, and one row per paid or given month.
create table allowance_periods (
  id bigint generated always as identity primary key,
  user_id bigint not null references accounts(id) on delete cascade,
  kind text not null check (kind in ('trial', 'plan')),
  starts_at timestamptz not null default now(),
  ends_at timestamptz, -- none for the trial
  allowance bigint not null check (allowance >= 0),
  used bigint not null default 0 check (used >= 0),
  unique (user_id, kind, starts_at),
  check ((kind = 'trial') = (ends_at is null))
);
create unique index one_trial on allowance_periods(user_id) where kind = 'trial';

-- Set aside before each request, so that parallel work cannot spend the same amount twice. Released after a while if a worker stopped.
create table allowance_reservations (
  id bigint generated always as identity primary key,
  period_id bigint not null references allowance_periods(id) on delete cascade,
  amount bigint not null check (amount >= 0),
  expires_at timestamptz not null
);
create index reservations_by_period on allowance_reservations(period_id);

create table payments (
  invoice text primary key,
  user_id bigint references accounts(id) on delete set null,
  amount int not null,
  currency text not null,
  status text not null,
  at timestamptz not null
);

-- Each message of Stripe is dealt with once, even if it arrives twice.
create table payment_messages (id text primary key, kind text not null, received_at timestamptz not null default now());
