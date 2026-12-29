--! Previous: sha1:bd098183aea5d091c254e369e44bda27fdb43f03
--! Hash: sha1:eb280b5155e8602a085ce4f862ec0aa7f12ba7c1

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop function if exists app_public.recorded_project_by_org_and_slug(text, text);
drop function if exists app_public.delete_project(uuid);
drop function if exists app_hidden.restore_project(uuid, uuid);
drop trigger if exists _500_keep_deleted on app_public.projects;
drop trigger if exists _500_keep_if_recorded on app_public.projects;
drop function if exists app_private.tg_projects__keep_deleted();
drop function if exists app_private.tg_projects__keep_if_recorded();
drop function if exists app_hidden.project_has_recording(uuid);
drop policy if exists hide_deleted on app_public.projects;
-- Recreated in 300 with deleted_at
drop trigger if exists _900_cloud_sync_hint_update on app_public.projects;
alter table app_public.projects drop column if exists deleted_at;

--! split: 300-project-deleted-at.sql
alter table app_public.projects add column deleted_at timestamptz;

comment on column app_public.projects.deleted_at is
  E'@omit\nWhen it was deleted. Only a project with a recording is kept, so the recording still plays; it is hidden everywhere else.';

-- Replaces the generated delete, which errors when the row is kept
comment on table app_public.projects is E'@omit delete';

-- Restrictive, so it applies on top of every other policy
create policy hide_deleted on app_public.projects as restrictive
  for all using (deleted_at is null);

-- Plus deleted_at, so the other side hears about a hidden project
drop trigger if exists _900_cloud_sync_hint_update on app_public.projects;
create trigger _900_cloud_sync_hint_update
  after update on app_public.projects
  for each row when (
    (OLD.name, OLD.target_date, OLD.target_time, OLD.category_id, OLD.is_temporary, OLD.deleted_at)
      is distinct from
    (NEW.name, NEW.target_date, NEW.target_time, NEW.category_id, NEW.is_temporary, NEW.deleted_at)
  )
  execute procedure app_private.tg__cloud_sync_hint('organization_id');

--! split: 400-hide-deleted-projects.sql
-- Security definer functions skip the hide_deleted policy, so these check it

create or replace function app_public.current_user_can_access_project(project_id uuid) returns boolean as $$
  select exists(select 1 from app_public.projects where id = project_id and deleted_at is null and organization_id in (select app_public.current_user_member_organization_ids()));
$$ language sql stable security definer set search_path to pg_catalog, public, pg_temp;

create or replace function app_hidden.lock_project_for_capture(project_id uuid)
returns app_public.projects as $$
declare
  project app_public.projects;
begin
  select p.* into project
    from app_public.projects p
   where p.id = lock_project_for_capture.project_id
     and p.deleted_at is null
     and p.organization_id in (select app_public.current_user_member_organization_ids())
     for update of p;
  if project.id is null then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;
  return project;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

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
        and p.deleted_at is null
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

-- Covers the worker's schedule and the start/stop times shown
create or replace function app_hidden.capture_window(project app_public.projects) returns tstzrange as $$
  select case
    when project.deleted_at is not null then null
    when not c.capture_auto_record or project.target_date is null then null
    -- A day with no time would mean recording all day
    when coalesce(project.target_time, c.start_time) is null then null
    else (
      select tstzrange(
        lower(w) - make_interval(mins => c.capture_lead_minutes),
        upper(w) + make_interval(mins => c.capture_trail_minutes)
      )
      from app_hidden.project_window(project) w
    )
  end
  from app_public.categories c
  where c.id = project.category_id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

create or replace function app_public.duplicate_project(project_id uuid, name text default null) returns app_public.projects as $$
declare
  v_source app_public.projects;
  v_project app_public.projects;
  v_name text;
  v_base_slug citext;
  v_slug citext;
  v_suffix int := 1;
begin
  select * into v_source from app_public.projects where id = project_id and deleted_at is null;

  if v_source.id is null then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;

  if v_source.organization_id not in (select app_public.current_user_member_organization_ids()) then
    raise exception 'You do not have access to this project' using errcode = 'DNIED';
  end if;

  v_name := coalesce(
    duplicate_project.name,
    case when v_source.name = '' then '' else v_source.name || ' (copy)' end
  );

  v_base_slug := v_source.slug || '-copy';
  v_slug := v_base_slug;

  while exists(
    select 1 from app_public.projects
    where organization_id = v_source.organization_id and slug = v_slug
  ) loop
    v_suffix := v_suffix + 1;
    v_slug := v_base_slug || '-' || v_suffix;
  end loop;

  insert into app_public.projects (
    organization_id,
    creator_user_id,
    name,
    slug,
    category_id,
    target_date,
    target_time
  ) values (
    v_source.organization_id,
    app_public.current_user_id(),
    v_name,
    v_slug,
    v_source.category_id,
    v_source.target_date,
    v_source.target_time
  ) returning * into v_project;

  insert into app_public.project_tags (project_id, tag_id)
  select v_project.id, pt.tag_id
  from app_public.project_tags pt
  where pt.project_id = v_source.id;

  -- Defined in 900-create-full-project.sql
  perform app_hidden.copy_project_content(v_source.id, v_project.id);
  select * into v_project from app_public.projects where id = v_project.id;

  return v_project;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

create or replace function app_hidden.copy_project_content(p_from uuid, p_to uuid) returns void as $$
declare
  v_from app_public.projects;
  v_to app_public.projects;
begin
  select * into v_from from app_public.projects where id = p_from and deleted_at is null;
  select * into v_to from app_public.projects where id = p_to;

  -- Deleted since it was picked: leave the new project blank
  if v_from.id is null and v_to.id is not null then
    return;
  end if;

  if v_from.id is null or v_to.id is null
    or v_from.organization_id <> v_to.organization_id
    or v_from.organization_id not in (select app_public.current_user_member_organization_ids())
  then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;

  update app_public.projects set document = v_from.document where id = p_to;

  insert into app_public.project_medias (project_id, media_id, plugin_id)
  select p_to, pm.media_id, pm.plugin_id
  from app_public.project_medias pm
  where pm.project_id = p_from
  on conflict do nothing;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

create or replace function app_private.tg_categories__forbid_template_from_other_org() returns trigger as $$
begin
  if NEW.template_project_id is not null and not exists (
    select 1 from app_public.projects
    where id = NEW.template_project_id and organization_id = NEW.organization_id
  ) then
    raise exception 'The default project must belong to the same organization' using errcode = 'CRORG';
  end if;
  if NEW.template_project_id is not null and exists (
    select 1 from app_public.projects
    where id = NEW.template_project_id and deleted_at is not null
  ) then
    raise exception 'That project was deleted' using errcode = 'NTFND';
  end if;
  return NEW;
end;
$$ language plpgsql security definer set search_path to pg_catalog, public, pg_temp;

--! split: 500-keep-deleted-projects.sql
/*
 * Deleting a project hides it instead, so its recordings still play and it
 * can be brought back. A trigger, so every path is covered: the app, sync
 * both ways, and anything added later.
 */
create function app_private.tg_projects__keep_deleted() returns trigger as $$
begin
  -- Hidden or gone, its open editors and screens are told by the server
  perform pg_notify('project_deleted', OLD.id::text);
  -- A deliberate purge, a throwaway demo, or its organization is being deleted
  if current_setting('app.purge_projects', true) = 'on'
     or OLD.is_temporary
     or not exists (select 1 from app_public.organizations o where o.id = OLD.organization_id) then
    return OLD;
  end if;
  -- Already hidden: only a purge removes it
  if OLD.deleted_at is not null then
    return null;
  end if;

  -- What the foreign keys would have done
  delete from app_public.capture_takes t
   where t.project_id = OLD.id and t.started_at > now();
  update app_public.capture_takes t set stopped_at = now()
   where t.project_id = OLD.id and t.stopped_at is null and t.cancelled_at is null
     and (t.stops_at is null or t.stops_at > now());
  delete from app_private.capture_invites i where i.project_id = OLD.id;
  update app_public.screens s set current_project_id = null
   where s.current_project_id = OLD.id;
  update app_public.categories c set template_project_id = null
   where c.template_project_id = OLD.id;

  -- Frees the slug for a new project
  update app_public.projects p
     set deleted_at = now(),
         slug = OLD.slug || '-deleted-' || substr(replace(OLD.id::text, '-', ''), 1, 8)
   where p.id = OLD.id;
  return null;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

create trigger _500_keep_deleted
  before delete on app_public.projects
  for each row execute procedure app_private.tg_projects__keep_deleted();

create function app_public.delete_project(project_id uuid) returns void as $$
begin
  if not exists (select 1 from app_public.projects p where p.id = delete_project.project_id) then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;
  delete from app_public.projects p where p.id = delete_project.project_id;
  -- Still visible, so not hidden: the visitor may see it but not delete it
  if exists (select 1 from app_public.projects p where p.id = delete_project.project_id) then
    raise exception 'You can''t delete this project' using errcode = 'DNIED';
  end if;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

comment on function app_public.delete_project(uuid) is
  E'Deletes a project. It''s kept hidden, with its recordings.';

-- For the cloud's sync: a hidden project edited on the other side comes back
create function app_hidden.restore_project(project_id uuid, organization_id uuid) returns boolean as $$
  update app_public.projects p set deleted_at = null
   where p.id = restore_project.project_id
     and p.organization_id = restore_project.organization_id
     and p.organization_id in (select app_public.current_user_member_organization_ids())
     and p.deleted_at is not null
  returning true;
$$ language sql volatile security definer set search_path to pg_catalog, public, pg_temp;

revoke all on function app_hidden.restore_project(uuid, uuid) from public;
grant execute on function app_hidden.restore_project(uuid, uuid) to :DATABASE_VISITOR;

--! split: 800-capture-policies.sql
-- The project checks below now go through a helper: hide_deleted would hide a
-- deleted project from them, and its recording's rows still need to sync

create or replace function app_hidden.project_in_organization(project_id uuid, organization_id uuid) returns boolean as $$
  select exists (
    select 1 from app_public.projects p
     where p.id = project_in_organization.project_id
       and p.organization_id = project_in_organization.organization_id
  );
$$ language sql stable security definer set search_path to pg_catalog, public, pg_temp;

drop policy if exists insert_for_org_member on app_public.capture_sources;
create policy insert_for_org_member on app_public.capture_sources for insert with check (
  organization_id in (select app_public.current_user_member_organization_ids())
  and app_hidden.project_in_organization(project_id, organization_id)
);

drop policy if exists update_for_org_member on app_public.capture_sources;
create policy update_for_org_member on app_public.capture_sources for update
  using (organization_id in (select app_public.current_user_member_organization_ids()))
  with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and app_hidden.project_in_organization(project_id, organization_id)
  );

drop policy if exists insert_for_org_member on app_public.capture_takes;
create policy insert_for_org_member on app_public.capture_takes for insert with check (
  organization_id in (select app_public.current_user_member_organization_ids())
  and app_hidden.project_in_organization(project_id, organization_id)
);

drop policy if exists update_for_org_member on app_public.capture_takes;
create policy update_for_org_member on app_public.capture_takes for update
  using (organization_id in (select app_public.current_user_member_organization_ids()))
  with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and app_hidden.project_in_organization(project_id, organization_id)
  );

drop policy if exists insert_for_org_member on app_public.capture_tracks;
create policy insert_for_org_member on app_public.capture_tracks for insert with check (
  organization_id in (select app_public.current_user_member_organization_ids())
  and app_hidden.project_in_organization(project_id, organization_id)
  and take_id in (select t.id from app_public.capture_takes t where t.project_id = capture_tracks.project_id)
  and source_id in (select s.id from app_public.capture_sources s where s.project_id = capture_tracks.project_id)
);

drop policy if exists update_for_org_member on app_public.capture_tracks;
create policy update_for_org_member on app_public.capture_tracks for update
  using (organization_id in (select app_public.current_user_member_organization_ids()))
  with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and app_hidden.project_in_organization(project_id, organization_id)
    and take_id in (select t.id from app_public.capture_takes t where t.project_id = capture_tracks.project_id)
    and source_id in (select s.id from app_public.capture_sources s where s.project_id = capture_tracks.project_id)
  );
