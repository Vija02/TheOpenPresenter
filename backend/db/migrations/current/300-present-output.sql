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
