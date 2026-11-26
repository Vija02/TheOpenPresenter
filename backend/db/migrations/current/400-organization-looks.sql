create table app_public.organization_looks (
  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  key text not null,
  look jsonb not null,
  deleted_at timestamptz null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, key)
);

create trigger _100_timestamps
  before insert or update on app_public.organization_looks
  for each row
  execute procedure app_private.tg__timestamps();

alter table app_public.organization_looks enable row level security;
create policy select_own on app_public.organization_looks
  for select using (organization_id in (select app_public.current_user_member_organization_ids()));
grant select on app_public.organization_looks to :DATABASE_VISITOR;

comment on table app_public.organization_looks is
  E'An organization''s screen looks. Every project keeps a copy in its document, kept current by the server.\n@omit';
comment on column app_public.organization_looks.key is
  E'As projects name it, eg. `confidence-2`. Can also be a built-in look, eg. to turn it off.';
comment on column app_public.organization_looks.look is
  E'A project look: `{ name, base, plugins, styles, hidden }`.';
comment on column app_public.organization_looks.deleted_at is
  E'Deleted looks are kept, so a project opened later drops its copy instead of saving it back.';

-- Tells the server to refresh open projects
create function app_private.tg_organization_looks__notify() returns trigger as $$
begin
  perform pg_notify(
    'organization_looks',
    json_build_object('organizationId', NEW.organization_id, 'key', NEW.key)::text
  );
  return null;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

create trigger _900_notify
  after insert or update on app_public.organization_looks
  for each row
  execute procedure app_private.tg_organization_looks__notify();
