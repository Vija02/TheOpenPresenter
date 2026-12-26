--! Previous: sha1:6edb48a3a7ab1b384c741754c3f704e5be87df5e
--! Hash: sha1:ea072feee04c822ec86dff0ca7d03a7dd3501c73

--! split: 1-current.sql
-- Enter migration here

--! split: 100-past-session-guesses.sql
drop table if exists app_private.past_session_guesses;
drop table if exists app_private.past_session_checks;

create table app_private.past_session_guesses (
  id uuid primary key default gen_random_uuid(),
  project_id uuid not null references app_public.projects(id) on delete cascade,
  active_from timestamptz not null,
  active_to timestamptz not null,
  changes int not null,
  started_at timestamptz,
  ended_at timestamptz,
  dismissed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (project_id, active_from, active_to),
  check ((started_at is null) = (ended_at is null)),
  check (started_at < ended_at)
);

alter table app_private.past_session_guesses enable row level security;

comment on table app_private.past_session_guesses is
  E'Each stretch a project was in use on a real screen, and when we think someone presented in it.';
comment on column app_private.past_session_guesses.active_from is
  E'The whole stretch, with any setup or rehearsal.';
comment on column app_private.past_session_guesses.started_at is
  E'When we think they presented. Null when it did not look like presenting.';
comment on column app_private.past_session_guesses.changes is
  E'How many changes it was guessed from. It is guessed again when more arrive late.';
comment on column app_private.past_session_guesses.dismissed_at is
  E'Someone said not to suggest it again.';

create table app_private.past_session_checks (
  project_id uuid primary key references app_public.projects(id) on delete cascade,
  last_update_id bigint not null,
  screen_count int not null,
  checked_at timestamptz not null default now()
);

alter table app_private.past_session_checks enable row level security;

comment on table app_private.past_session_checks is
  E'What each project had when it was last checked for guesses, so only ones with something new are checked again.';
