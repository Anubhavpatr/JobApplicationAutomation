create table applications (
  id bigint generated always as identity primary key,
  job_id bigint not null unique references jobs(id), -- a job can have only one application, ever
  state text not null default 'queued',
  note text, -- why it is in this state, for the user
  attempts int not null default 0, -- preparations started since the last one that finished
  resume jsonb,
  resume_notes jsonb not null default '[]',
  cover_letter text not null default '',
  letter_problems jsonb not null default '[]',
  documents_for text, -- fingerprint of what the documents were made from
  fields jsonb not null default '[]',
  answers jsonb not null default '[]',
  form_problems jsonb not null default '[]',
  has_screenshot boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index applications_state on applications (state, id);

create table application_events (
  id bigint generated always as identity primary key,
  application_id bigint not null references applications(id) on delete cascade,
  message text not null,
  at timestamptz not null default now()
);
create index application_events_application on application_events (application_id);

create table questions (
  id bigint generated always as identity primary key,
  wording text not null, -- the text without case, punctuation and the company's name
  scope text not null, -- everywhere, place:<keys> or company:<name>
  options jsonb not null,
  applies_to text not null,
  text text not null,
  help text not null,
  kind text not null,
  multiple boolean not null,
  max_length int not null, -- 0 for no limit
  suggestion text not null default '',
  answer jsonb,
  answered_at timestamptz,
  created_at timestamptz not null default now()
);
-- Everything that decides whether an answer fits is part of what makes a question the same. Otherwise a saved answer that
-- does not fit would be asked for and refused forever. Hashed, because lists of options can be too long for an index.
create unique index questions_identity on questions (md5(wording), scope, md5(options::text), multiple, max_length);

create table application_questions (
  application_id bigint not null references applications(id) on delete cascade,
  question_id bigint not null references questions(id) on delete cascade,
  primary key (application_id, question_id)
);
create index application_questions_question on application_questions (question_id);

create table work (
  id boolean primary key default true check (id),
  paused boolean not null default false
);
insert into work default values;
