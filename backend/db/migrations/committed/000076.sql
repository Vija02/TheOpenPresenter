--! Previous: sha1:94902f2b331c912b3fc357e4a9862655ca467a99
--! Hash: sha1:7f73ae39ab34a07063897db0d3880d6223e301f3

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop table if exists app_public.organization_outputs cascade;
drop function if exists app_private.tg_organization_outputs__notify();
drop function if exists app_public.delete_organization_output(uuid, text);
drop function if exists app_public.save_organization_output(uuid, text, jsonb, uuid);

--! split: 400-organization-outputs.sql
create table app_public.organization_outputs (
  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  key text not null,
  output jsonb not null check (jsonb_typeof(output) = 'object'),
  deleted_at timestamptz null check (deleted_at is null or key <> '1'),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (organization_id, key)
);

create trigger _100_timestamps
  before insert or update on app_public.organization_outputs
  for each row
  execute procedure app_private.tg__timestamps();

alter table app_public.organization_outputs enable row level security;
create policy select_own on app_public.organization_outputs
  for select using (organization_id in (select app_public.current_user_member_organization_ids()));
grant select on app_public.organization_outputs to :DATABASE_VISITOR;

comment on table app_public.organization_outputs is
  E'An organization''s outputs, copied into each project by the server. Main is key `1`.';
comment on column app_public.organization_outputs.output is
  E'As in a project''s `state.outputs`.';
comment on column app_public.organization_outputs.deleted_at is
  E'Kept, so projects opened later drop their copy.';

-- Tells the server to refresh open projects, except the one that saved
create function app_private.tg_organization_outputs__notify() returns trigger as $$
begin
  perform pg_notify(
    'organization_outputs',
    json_build_object(
      'organizationId', NEW.organization_id,
      'key', NEW.key,
      'projectId', nullif(current_setting('app.output_source_project', true), '')
    )::text
  );
  return null;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

create trigger _900_notify
  after insert or update on app_public.organization_outputs
  for each row
  execute procedure app_private.tg_organization_outputs__notify();

--! split: 900-organization-output-functions.sql
-- Doesn't bring back a deleted output
create function app_public.save_organization_output(
  organization_id uuid,
  key text,
  output jsonb,
  project_id uuid default null
) returns void as $$
#variable_conflict use_column
begin
  if not (save_organization_output.organization_id in (select app_public.current_user_member_organization_ids())) then
    raise exception 'Only members can change outputs' using errcode = 'DNIED';
  end if;

  perform set_config('app.output_source_project', coalesce(save_organization_output.project_id::text, ''), true);
  insert into app_public.organization_outputs (organization_id, key, output)
  values (save_organization_output.organization_id, save_organization_output.key, save_organization_output.output)
  on conflict (organization_id, key) do update set output = excluded.output
  where organization_outputs.deleted_at is null;
  perform set_config('app.output_source_project', '', true);
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.save_organization_output(uuid, text, jsonb, uuid) is
  E'Saves an output for every project in the organization. `project_id` is the project it was edited in, which already has it.';

revoke all on function app_public.save_organization_output(uuid, text, jsonb, uuid) from public;
grant execute on function app_public.save_organization_output(uuid, text, jsonb, uuid) to :DATABASE_VISITOR;

create function app_public.delete_organization_output(organization_id uuid, key text) returns void as $$
#variable_conflict use_column
begin
  if not (delete_organization_output.organization_id in (select app_public.current_user_member_organization_ids())) then
    raise exception 'Only members can delete outputs' using errcode = 'DNIED';
  end if;
  if delete_organization_output.key = '1' then
    raise exception 'Main can''t be deleted' using errcode = 'DNIED';
  end if;

  insert into app_public.organization_outputs (organization_id, key, output, deleted_at)
  values (delete_organization_output.organization_id, delete_organization_output.key, '{}', now())
  on conflict (organization_id, key) do update set deleted_at = now();
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.delete_organization_output(uuid, text) is
  E'Deletes an output from every project in the organization. Main can''t be deleted.';

revoke all on function app_public.delete_organization_output(uuid, text) from public;
grant execute on function app_public.delete_organization_output(uuid, text) to :DATABASE_VISITOR;
