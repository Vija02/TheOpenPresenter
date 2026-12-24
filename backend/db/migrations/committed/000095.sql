--! Previous: sha1:0aaeaf45b5bfa1bf7cd0680a7a995200fcf604b9
--! Hash: sha1:6edb48a3a7ab1b384c741754c3f704e5be87df5e

--! split: 1-current.sql
-- Enter migration here

--! split: 100-recording-for-everyone.sql
-- Recording is for every organization. Cameras and audio are still experimental.

create or replace function app_hidden.capture_window(project app_public.projects) returns tstzrange
language sql stable
set search_path to pg_catalog, public, pg_temp
as $$
  select case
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
$$;

create or replace function app_hidden.lock_project_for_capture(project_id uuid) returns app_public.projects
language plpgsql security definer
set search_path to pg_catalog, public, pg_temp
as $$
declare
  project app_public.projects;
begin
  select p.* into project
    from app_public.projects p
   where p.id = lock_project_for_capture.project_id
     and p.organization_id in (select app_public.current_user_member_organization_ids())
     for update of p;
  if project.id is null then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;
  return project;
end;
$$;

create or replace function app_hidden.lock_project_for_capture_source(project_id uuid) returns app_public.projects
language plpgsql security definer
set search_path to pg_catalog, public, pg_temp
as $$
declare
  project app_public.projects;
begin
  project := app_hidden.lock_project_for_capture(project_id);
  if not exists (
    select 1 from app_public.organizations o
     where o.id = project.organization_id and o.experimental_features_enabled
  ) then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;
  return project;
end;
$$;

revoke all on function app_hidden.lock_project_for_capture_source(uuid) from public;

create or replace function app_public.create_capture_invite(project_id uuid) returns text
language plpgsql security definer
set search_path to pg_catalog, public, pg_temp
as $$
declare
  project app_public.projects;
  token text := encode(gen_random_bytes(24), 'hex');
begin
  project := app_hidden.lock_project_for_capture_source(project_id);
  delete from app_private.capture_invites i where i.expires_at < now();
  insert into app_private.capture_invites
    (token_hash, organization_id, project_id, created_by, expires_at)
  values (
    encode(digest(token, 'sha256'), 'hex'), project.organization_id, project.id,
    app_public.current_user_id(), now() + interval '1 day'
  );
  return token;
end;
$$;

create or replace function app_public.register_capture_camera(project_id uuid, device_key text, label text) returns text
language plpgsql security definer
set search_path to pg_catalog, public, pg_temp
as $$
declare
  project app_public.projects;
begin
  project := app_hidden.lock_project_for_capture_source(project_id);
  return app_hidden.claim_capture_source(project.organization_id, project.id, device_key, label);
end;
$$;

create or replace function app_public.register_capture_source(project_id uuid, device_key text, label text, kind text) returns text
language plpgsql security definer
set search_path to pg_catalog, public, pg_temp
as $$
declare
  project app_public.projects;
begin
  if kind not in ('camera', 'audio') then
    raise exception 'Unknown kind of device' using errcode = 'CHECK';
  end if;
  project := app_hidden.lock_project_for_capture_source(project_id);
  return app_hidden.claim_capture_source(
    project.organization_id, project.id, device_key, label, kind
  );
end;
$$;
