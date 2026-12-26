-- Gives every personal record an owner. Data from before there were accounts goes to one new account, which the admin hands over.
create temporary table before_move on commit drop as select
  (select count(*) from profile) as profiles, (select count(*) from settings) as settings, (select count(*) from provider_keys) as keys,
  (select count(*) from applications) as applications, (select count(*) from application_events) as events, (select count(*) from questions) as questions,
  (select count(*) from application_questions) as links, (select count(*) from jobs where scored_for is not null) as scores,
  (select count(*) from sources where not enabled) as turned_off, (select count(*) from search_preferences where value <> '{}' or suggested_titles <> '{}') as searches;

insert into accounts(role, name, holds_moved_data) select 'user', 'Existing data', true from before_move
  where profiles + settings + keys + applications + questions + turned_off + searches > 0;
create temporary table new_owner on commit drop as select id from accounts where holds_moved_data;

-- Settings: some concern one user, some everyone.
create table user_settings (
  user_id bigint primary key references accounts(id) on delete cascade,
  value jsonb not null,
  updated_at timestamptz not null default now()
);
insert into user_settings(user_id, value, updated_at) select new_owner.id, value - 'workers' - 'syncIntervalHours', updated_at from settings, new_owner;
create table system_settings (
  id boolean primary key default true check (id),
  value jsonb not null default '{}',
  updated_at timestamptz not null default now()
);
insert into system_settings(value) select coalesce((select jsonb_strip_nulls(jsonb_build_object('workers', value -> 'workers', 'syncIntervalHours', value -> 'syncIntervalHours')) from settings), '{}');

create table own_ai_keys (
  user_id bigint not null references accounts(id) on delete cascade,
  provider text not null,
  encrypted_key text not null,
  updated_at timestamptz not null default now(),
  primary key (user_id, provider)
);
insert into own_ai_keys select new_owner.id, provider, encrypted_key, updated_at from provider_keys, new_owner;

-- The profile keeps its earlier versions, so an application always shows what it was made from.
create table resume_versions (
  id bigint generated always as identity primary key,
  user_id bigint not null references accounts(id) on delete cascade,
  facts jsonb not null,
  resume jsonb not null,
  created_at timestamptz not null default now(),
  unique (user_id, id)
);
insert into resume_versions(user_id, facts, resume, created_at) select new_owner.id, facts, resume, updated_at from profile, new_owner;

create table user_search (
  user_id bigint primary key references accounts(id) on delete cascade,
  value jsonb not null default '{}',
  suggested_titles text[] not null default '{}',
  suggested_for text -- fingerprint of the resume the suggestions were made from
);
insert into user_search select new_owner.id, value, suggested_titles, suggested_for from search_preferences, new_owner where value <> '{}' or suggested_titles <> '{}';

create table job_scores (
  user_id bigint not null references accounts(id) on delete cascade,
  job_id bigint not null references jobs(id) on delete cascade,
  score real not null,
  matched_skills text[] not null,
  missing_skills text[] not null,
  scored_for text not null, -- fingerprint of the resume the score belongs to
  primary key (user_id, job_id)
);
create index job_scores_job on job_scores (job_id);
insert into job_scores select new_owner.id, jobs.id, coalesce(score, 0), matched_skills, missing_skills, scored_for from jobs, new_owner where scored_for is not null;

create table sources_turned_off (
  user_id bigint not null references accounts(id) on delete cascade,
  source_id bigint not null references sources(id) on delete cascade,
  primary key (user_id, source_id)
);
insert into sources_turned_off select new_owner.id, sources.id from sources, new_owner where not enabled;

create table paused_users (user_id bigint primary key references accounts(id) on delete cascade);
insert into paused_users select new_owner.id from work, new_owner where paused;

alter table applications add column user_id bigint references accounts(id) on delete cascade,
  add column resume_version_id bigint, add column search_used jsonb; -- which titles and places led to it
update applications set user_id = (select id from new_owner), resume_version_id = (select max(id) from resume_versions), search_used = (select value from user_search);
alter table applications alter column user_id set not null, add unique (user_id, id),
  drop constraint applications_job_id_key, add constraint once_per_user_and_job unique (user_id, job_id), -- a user can have only one application for a job, ever
  add foreign key (user_id, resume_version_id) references resume_versions(user_id, id);
drop index applications_state;
create index applications_state on applications (user_id, state, id);
create index applications_waiting on applications (state, id) where state in ('queued', 'approved', 'preparing', 'submitting');
create index applications_job on applications (job_id);

alter table questions add column user_id bigint references accounts(id) on delete cascade;
update questions set user_id = (select id from new_owner);
alter table questions alter column user_id set not null, add unique (user_id, id);
drop index questions_identity;
create unique index questions_identity on questions (user_id, md5(wording), scope, md5(options::text), multiple, max_length);

-- Both sides must have the same owner. The database refuses anything else.
alter table application_questions add column user_id bigint;
update application_questions set user_id = (select id from new_owner);
alter table application_questions alter column user_id set not null,
  drop constraint application_questions_application_id_fkey, drop constraint application_questions_question_id_fkey,
  add foreign key (user_id, application_id) references applications(user_id, id) on delete cascade,
  add foreign key (user_id, question_id) references questions(user_id, id) on delete cascade;

-- Only users have personal data. An admin account cannot own any of it.
create function only_users_own_data() returns trigger language plpgsql as $$
begin
  if not exists (select 1 from accounts where id = new.user_id and role = 'user') then raise exception 'Only a user account can own personal data'; end if;
  return new;
end $$;
do $$
declare name text;
begin
  foreach name in array array['user_settings', 'own_ai_keys', 'resume_versions', 'user_search', 'job_scores', 'sources_turned_off', 'paused_users', 'applications', 'questions'] loop
    execute format('create trigger owned_by_user before insert or update of user_id on %I for each row execute function only_users_own_data()', name);
  end loop;
end $$;

-- Nothing may be lost. Any difference undoes the whole move.
do $$
declare b record;
begin
  select * into b from before_move;
  if (b.profiles, b.settings, b.keys, b.applications, b.events, b.questions, b.links, b.scores, b.turned_off, b.searches) is distinct from (
    (select count(*) from resume_versions), (select count(*) from user_settings), (select count(*) from own_ai_keys), (select count(*) from applications),
    (select count(*) from application_events), (select count(*) from questions), (select count(*) from application_questions), (select count(*) from job_scores),
    (select count(*) from sources_turned_off), (select count(*) from user_search)) then
    raise exception 'Moving the existing data would lose records, so nothing was changed';
  end if;
end $$;

drop table settings, provider_keys, profile, search_preferences, work;
alter table jobs drop column score, drop column scored_for, drop column matched_skills, drop column missing_skills;
alter table sources drop column enabled;
