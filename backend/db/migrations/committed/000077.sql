--! Previous: sha1:7f73ae39ab34a07063897db0d3880d6223e301f3
--! Hash: sha1:5dd304321ce58a84b83150f843a6bef15110039c

--! split: 1-current.sql
-- Output ids are organization-wide, so a screen keeps its output across projects
create or replace function app_public.set_existing_project_to_screen(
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
    current_renderer_id = coalesce(nullif(renderer_id, ''), s.current_renderer_id)
  where s.id = screen_id
  returning * into result;

  return result;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.set_existing_project_to_screen(uuid, uuid, text) is
  E'Shows a project on a screen. With `renderer_id`, also picks which output; otherwise the screen keeps its output.';

create or replace function app_public.delete_organization_output(organization_id uuid, key text) returns void as $$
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

  update app_public.screens
  set current_renderer_id = '1'
  where screens.organization_id = delete_organization_output.organization_id
    and current_renderer_id = delete_organization_output.key;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;
