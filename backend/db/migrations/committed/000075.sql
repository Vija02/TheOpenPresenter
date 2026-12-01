--! Previous: sha1:21a4db27947599451ec87b5bbe960475f5165436
--! Hash: sha1:94902f2b331c912b3fc357e4a9862655ca467a99

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop table if exists app_public.organization_looks cascade;
drop function if exists app_private.tg_organization_looks__notify();
drop function if exists app_public.delete_organization_look(uuid, text);
drop function if exists app_public.save_organization_look(uuid, text, jsonb, uuid);

--! split: 300-present-output.sql
drop function if exists app_public.set_existing_project_to_screen(uuid, uuid);
drop function if exists app_public.set_existing_project_to_screen(uuid, uuid, text);

create function app_public.set_existing_project_to_screen(
  screen_id uuid,
  project_id uuid default null,
  renderer_id text default null
) returns app_public.screens as $$
declare
  result app_public.screens;
begin
  if not app_private.current_session_can_control_screen(screen_id) then
    raise exception 'You do not have control of this screen' using errcode = 'NACES';
  end if;

  if project_id is not null then
    if not exists (
      select 1
      from app_public.screens s, app_public.projects p
      where s.id = screen_id
        and p.id = project_id
        and (
          p.organization_id = s.organization_id
          or p.organization_id in (select app_public.current_user_member_organization_ids())
          or p.is_public is true
        )
    ) then
      raise exception 'Project not accessible' using errcode = 'NTFND';
    end if;
  end if;

  update app_public.screens s
  set current_project_id = project_id,
    current_renderer_id = case
      when nullif(renderer_id, '') is not null then renderer_id
      when project_id is not distinct from s.current_project_id then s.current_renderer_id
      else '1'
    end
  where s.id = screen_id
  returning * into result;

  return result;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.set_existing_project_to_screen(uuid, uuid, text) is
  E'Shows a project on a screen. With `renderer_id`, also picks which output; otherwise a new project starts on Main.';

revoke all on function app_public.set_existing_project_to_screen(uuid, uuid, text) from public;
grant execute on function app_public.set_existing_project_to_screen(uuid, uuid, text) to :DATABASE_VISITOR;

--! split: 400-organization-looks.sql
create table app_public.organization_looks (
  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  key text not null,
  look jsonb not null check (jsonb_typeof(look) = 'object'),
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
  E'An organization''s looks, copied into each project by the server.';
comment on column app_public.organization_looks.look is
  E'As in a project''s `state.looks`.';
comment on column app_public.organization_looks.deleted_at is
  E'Kept, so projects opened later drop their copy.';

-- Tells the server to refresh open projects, except the one that saved
create function app_private.tg_organization_looks__notify() returns trigger as $$
begin
  perform pg_notify(
    'organization_looks',
    json_build_object(
      'organizationId', NEW.organization_id,
      'key', NEW.key,
      'projectId', nullif(current_setting('app.look_source_project', true), '')
    )::text
  );
  return null;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

create trigger _900_notify
  after insert or update on app_public.organization_looks
  for each row
  execute procedure app_private.tg_organization_looks__notify();

--! split: 900-organization-look-functions.sql
-- Doesn't bring back a deleted look
create function app_public.save_organization_look(
  organization_id uuid,
  key text,
  look jsonb,
  project_id uuid default null
) returns void as $$
#variable_conflict use_column
begin
  if not (save_organization_look.organization_id in (select app_public.current_user_member_organization_ids())) then
    raise exception 'Only members can change looks' using errcode = 'DNIED';
  end if;

  perform set_config('app.look_source_project', coalesce(save_organization_look.project_id::text, ''), true);
  insert into app_public.organization_looks (organization_id, key, look)
  values (save_organization_look.organization_id, save_organization_look.key, save_organization_look.look)
  on conflict (organization_id, key) do update set look = excluded.look
  where organization_looks.deleted_at is null;
  perform set_config('app.look_source_project', '', true);
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.save_organization_look(uuid, text, jsonb, uuid) is
  E'Saves a look for every project in the organization. `project_id` is the project it was edited in, which already has it.';

revoke all on function app_public.save_organization_look(uuid, text, jsonb, uuid) from public;
grant execute on function app_public.save_organization_look(uuid, text, jsonb, uuid) to :DATABASE_VISITOR;

-- Tombstone, even for a look never saved
create function app_public.delete_organization_look(organization_id uuid, key text) returns void as $$
#variable_conflict use_column
begin
  if not (delete_organization_look.organization_id in (select app_public.current_user_member_organization_ids())) then
    raise exception 'Only members can delete looks' using errcode = 'DNIED';
  end if;

  insert into app_public.organization_looks (organization_id, key, look, deleted_at)
  values (delete_organization_look.organization_id, delete_organization_look.key, '{}', now())
  on conflict (organization_id, key) do update set deleted_at = now();
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.delete_organization_look(uuid, text) is
  E'Deletes a look from every project in the organization.';

revoke all on function app_public.delete_organization_look(uuid, text) from public;
grant execute on function app_public.delete_organization_look(uuid, text) to :DATABASE_VISITOR;
