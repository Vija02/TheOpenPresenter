--! Previous: sha1:35607c95bef803890d4f3fd5dfafeb10469038de
--! Hash: sha1:ebce3b125dd783d0bdfde5f0152b6c5227e4d517

--! split: 1-current.sql
drop table if exists app_private.user_apps;

create table app_private.user_apps (
  user_id uuid not null references app_public.users(id) on delete cascade,
  app text not null check (app in ('studio', 'mobile')),
  version text not null,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  primary key (user_id, app)
);
alter table app_private.user_apps enable row level security;
