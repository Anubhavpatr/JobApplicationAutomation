-- Slow work is split into steps. Postgres is the record of them. Kafka only says which one is ready.
create table steps (
  id bigint generated always as identity primary key,
  user_id bigint references accounts(id) on delete cascade, -- null only for work about an account that is already gone
  application_id bigint,
  kind text not null,
  topic text not null,
  status text not null default 'pending' check (status in ('pending', 'published', 'processing', 'retrying', 'waiting', 'done', 'failed')),
  attempts int not null default 0,
  reason text, -- for the user, in plain words
  error text, -- kind and code only, for the admin
  trace text not null,
  input jsonb, -- can be personal, so it is removed when the step is done
  result jsonb, -- only for work a user follows on screen, and removed after a day
  sent_at timestamptz, -- set from the moment it is handed to Kafka until it ends. These count against the limits
  claim uuid, -- of the worker that is on it. Only that worker can save a result
  claimed_until timestamptz,
  run_at timestamptz not null default now(), -- when a waiting step looks again
  created_at timestamptz not null default now(),
  started_at timestamptz,
  finished_at timestamptz,
  foreign key (user_id, application_id) references applications(user_id, id) on delete cascade
);
create index steps_sent on steps (topic) where sent_at is not null;
create index steps_status on steps (status, topic) where status <> 'done';
create index steps_user on steps (user_id);
create index steps_application on steps (application_id);
-- An application is only ever worked on by one step at a time.
create unique index one_step_per_application on steps (application_id) where status not in ('done', 'failed');

-- Written together with the change it belongs to, so that neither can exist without the other (transactional outbox).
create table outbox (
  id bigint generated always as identity primary key,
  step_id bigint not null references steps(id) on delete cascade,
  due_at timestamptz not null default now(),
  published_at timestamptz
);
create index outbox_due on outbox (due_at) where published_at is null;
create index outbox_step on outbox (step_id);

alter table applications add column documents_printed boolean not null default false;
update applications set documents_printed = documents_for is not null and not letter_changed;
alter table applications drop column letter_changed;

-- Applications that were waiting or in the middle of being prepared start their first step.
update applications set state = 'queued' where state = 'preparing';
with added as (insert into steps(user_id, application_id, kind, topic, trace)
  select user_id, id, 'read_form', 'forms', md5(id::text) from applications where state = 'queued' order by id returning id)
insert into outbox(step_id) select id from added;
