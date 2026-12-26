-- What the AI suggested for a question, or for one field of an application during review. Kept only until it is answered.
create table answer_versions (
  id bigint generated always as identity primary key,
  user_id bigint not null references accounts(id) on delete cascade,
  question_id bigint references questions(id) on delete cascade,
  application_id bigint references applications(id) on delete cascade,
  field_key text,
  answer jsonb not null,
  evidence text not null default '',
  missing text not null default '',
  problems jsonb not null default '[]',
  provider text not null,
  model text not null,
  switched boolean not null,
  change text,
  wish text not null default '',
  at timestamptz not null default now(),
  check ((question_id is null) <> (application_id is null)),
  check ((application_id is null) = (field_key is null))
);
create index answer_versions_question on answer_versions(question_id, id desc);
create index answer_versions_application on answer_versions(application_id, field_key, id desc);
create index answer_versions_age on answer_versions(at);
