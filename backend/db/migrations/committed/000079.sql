--! Previous: sha1:6d7e099a514104e8192db92a33507c7bfdd2285f
--! Hash: sha1:192cb84585bb67bea1fe5610cee2341b813794f8

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop function if exists app_hidden.project_window(app_public.projects);
drop function if exists app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean);
drop function if exists app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean, text);
drop trigger if exists _200_time_zone on app_public.organizations;
drop function if exists app_private.tg_organizations__time_zone();
alter table app_public.organizations drop column if exists time_zone;

--! split: 300-organization-time-zone.sql
alter table app_public.organizations add column time_zone text not null default 'UTC';

-- Users no longer keep their own zone; the owner's becomes the organization's
update app_public.organizations o set time_zone = z.name
  from app_public.organization_memberships m
  join app_public.users u on u.id = m.user_id
  join pg_timezone_names z on z.name = u.onboarding_data->>'timeZone'
  where m.organization_id = o.id and m.is_owner;
update app_public.users set onboarding_data = onboarding_data - 'timeZone'
  where onboarding_data ? 'timeZone';

comment on column app_public.organizations.time_zone is
  E'IANA time zone, e.g. `Europe/London`. Wall-clock times like a category''s start time are in this zone.';

grant update(time_zone) on app_public.organizations to :DATABASE_VISITOR;

create function app_private.tg_organizations__time_zone() returns trigger as $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.time_zone) then
    raise exception 'Unknown time zone "%"', new.time_zone using errcode = 'INVLD';
  end if;
  return new;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

create trigger _200_time_zone
  before insert or update of time_zone on app_public.organizations
  for each row
  when (new.time_zone is not null)
  execute procedure app_private.tg_organizations__time_zone();

--! split: 400-project-window.sql
create function app_hidden.project_window(project app_public.projects) returns tstzrange as $$
  select case
    when project.target_date is null then null
    -- No time: the whole day
    when t.time is null then tstzrange(
      d.day::timestamp at time zone o.time_zone,
      (d.day + 1)::timestamp at time zone o.time_zone
    )
    -- Without a length, an hour
    else tstzrange(
      (d.day + t.time) at time zone o.time_zone,
      (d.day + t.time) at time zone o.time_zone
        + make_interval(mins => coalesce(c.duration_minutes, 60))
    )
  end
  from app_public.organizations o
  left join app_public.categories c on c.id = project.category_id
  cross join lateral (
    select (project.target_date at time zone 'UTC')::date as day
  ) d
  cross join lateral (
    select coalesce(project.target_time, c.start_time) as time
  ) t
  where o.id = project.organization_id;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_hidden.project_window(app_public.projects) is
  E'When a project runs: its day and time (else its category''s start time) in the organization''s zone, for the category''s length.';

--! split: 900-create-organization.sql
create function app_public.create_organization(
  slug citext,
  name text,
  organization_type app_public.organization_type default 'venue',
  is_public boolean default false,
  with_default_categories boolean default true,
  time_zone text default null
) returns app_public.organizations as $$
declare
  v_org app_public.organizations;
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to create an organization' using errcode = 'LOGIN';
  end if;
  -- Read by the insert trigger below; local to this transaction
  if not create_organization.with_default_categories then
    perform set_config('app.skip_default_categories', 'on', true);
  end if;
  insert into app_public.organizations (slug, name, organization_type, is_public, time_zone)
    values (
      create_organization.slug,
      create_organization.name,
      create_organization.organization_type,
      create_organization.is_public,
      -- A zone the database doesn't know falls back, rather than failing sign-up
      coalesce(
        (select z.name from pg_timezone_names z where z.name = create_organization.time_zone),
        'UTC'
      )
    )
    returning * into v_org;
  perform set_config('app.skip_default_categories', '', true);
  insert into app_public.organization_memberships (organization_id, user_id, is_owner, is_billing_contact)
    values (v_org.id, app_public.current_user_id(), true, true);
  return v_org;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

revoke all on function app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean, text) from public;
grant all on function app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean, text) to :DATABASE_VISITOR;
