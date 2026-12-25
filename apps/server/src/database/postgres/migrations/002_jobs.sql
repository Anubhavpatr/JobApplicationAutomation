create table sources (
  id bigint generated always as identity primary key,
  board text not null,
  company_id text not null,
  company text not null,
  enabled boolean not null default true,
  checked_at timestamptz,
  problem text,
  unique (board, company_id)
);

create table jobs (
  id bigint generated always as identity primary key,
  source_id bigint not null references sources(id) on delete cascade,
  external_id text not null,
  title text not null,
  title_words text[] not null,
  location text not null,
  place_keys text[] not null,
  remote boolean not null,
  url text not null,
  form_url text not null,
  description text not null,
  published_at timestamptz,
  first_seen_at timestamptz not null default now(),
  closed_at timestamptz,
  has_vector boolean not null default false,
  score real,
  scored_for text, -- fingerprint of the resume the score belongs to
  matched_skills text[] not null default '{}',
  missing_skills text[] not null default '{}',
  unique (source_id, external_id)
);
create index jobs_open on jobs (source_id) where closed_at is null;
create index jobs_title_words on jobs using gin (title_words);

create table search_preferences (
  id boolean primary key default true check (id),
  value jsonb not null default '{}',
  suggested_titles text[] not null default '{}',
  suggested_for text -- fingerprint of the resume the suggestions were made from
);
insert into search_preferences default values;
