--! Previous: sha1:adcfb19c0d39e2be537ba5d34ea359d9eec81dc8
--! Hash: sha1:9522aea84166d446e2ecdfdcfa754956a94d33bd

--! split: 100-reset.sql
-- Recording sessions sync with the cloud as a @cloudSync table.

drop function if exists app_hidden.auto_capture_take_id(app_public.projects);
drop trigger if exists _100_timestamps on app_public.capture_takes;
drop policy if exists insert_for_org_member on app_public.capture_takes;
drop policy if exists update_for_org_member on app_public.capture_takes;
drop policy if exists delete_for_org_member on app_public.capture_takes;
revoke insert, update, delete on app_public.capture_takes from :DATABASE_VISITOR;
alter table app_public.capture_takes drop column if exists updated_at;

--! split: 300-capture-takes-sync.sql
alter table app_public.capture_takes
  add column updated_at timestamptz not null default now();

create trigger _100_timestamps
  before insert or update on app_public.capture_takes
  for each row execute procedure app_private.tg__timestamps();

-- The cloud wins a conflict: a kept copy would be a second recording.
-- Hidden from GraphQL, which changes them through the capture functions.
comment on table app_public.capture_takes is
  E'@cloudSync\n@cloudSyncConflict cloudWins\n@omit create,update,delete\nOne recording of a project: from its category''s schedule, planned by hand, or started by pressing Record.';

-- Sync writes on the cloud as the member, so members need these
create policy insert_for_org_member on app_public.capture_takes
  for insert with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and project_id in (
      select p.id from app_public.projects p
       where p.organization_id = capture_takes.organization_id
    )
  );
create policy update_for_org_member on app_public.capture_takes
  for update using (
    organization_id in (select app_public.current_user_member_organization_ids())
  ) with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and project_id in (
      select p.id from app_public.projects p
       where p.organization_id = capture_takes.organization_id
    )
  );
create policy delete_for_org_member on app_public.capture_takes
  for delete using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );

grant insert, update, delete on app_public.capture_takes to :DATABASE_VISITOR;

/*
 * The same on every server, so the recording each side's worker starts becomes
 * one row when they sync. Built from what syncs as written (the cloud's
 * project id, its date and time), not the window: time zones don't sync, so
 * the two sides can work that out differently.
 */
create function app_hidden.auto_capture_take_id(project app_public.projects)
returns uuid as $$
  select md5(
    coalesce(project.cloud_project_id, project.id)::text
      || '/' || to_char(project.target_date at time zone 'UTC', 'YYYY-MM-DD')
      || '/' || coalesce(to_char(coalesce(project.target_time, c.start_time), 'HH24:MI:SS'), '')
  )::uuid
  from app_public.categories c
  where c.id = project.category_id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;
