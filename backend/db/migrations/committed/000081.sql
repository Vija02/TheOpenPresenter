--! Previous: sha1:edfad4bd5852235fc89ce5ecf054f138260d46f2
--! Hash: sha1:1fa5cd07db9c133a1e5e7394c578fb80bbbe9e83

--! split: 100-reset.sql
-- Recording services: takes, made by the worker at a project's time when its
-- category records, planned by hand, or started by pressing Record.
-- Drops everything the rest of this migration creates, so it re-runs cleanly.

drop function if exists app_public.plan_capture(uuid, timestamptz, timestamptz, boolean);
drop function if exists app_public.extend_capture(uuid, integer);
drop function if exists app_public.stop_capture(uuid);
drop function if exists app_public.start_capture(uuid);
drop function if exists app_hidden.lock_take_for_capture(uuid);
drop function if exists app_hidden.lock_project_for_capture(uuid);

drop function if exists app_public.projects_planned_capture_take(app_public.projects);
drop function if exists app_public.projects_current_capture_take(app_public.projects);
drop function if exists app_public.projects_auto_capture_starts_at(app_public.projects);
drop function if exists app_public.projects_auto_capture_stops_at(app_public.projects);
drop function if exists app_hidden.auto_capture_window(app_public.projects);
drop function if exists app_hidden.capture_window(app_public.projects);

drop table if exists app_public.capture_takes cascade;

alter table app_public.categories
  drop column if exists capture_auto_record,
  drop column if exists capture_lead_minutes,
  drop column if exists capture_trail_minutes;

--! split: 300-capture-takes.sql
/*
 * One recording of a project. Can be scheduled through category & project times (only created when started)
 * Or can be scheduled manually
 */
create table app_public.capture_takes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  project_id uuid not null references app_public.projects(id) on delete cascade,
  -- Who pressed Record or planned it; null when the worker started it
  started_by uuid references app_public.users(id) on delete set null,
  started_at timestamptz not null default now(),
  -- When it stops on its own; null records until someone presses Stop
  stops_at timestamptz,
  stopped_by uuid references app_public.users(id) on delete set null,
  stopped_at timestamptz,
  -- Only on planned ones: the project isn't to be recorded
  cancelled_by uuid references app_public.users(id) on delete set null,
  cancelled_at timestamptz,
  is_planned boolean not null default false,
  created_at timestamptz not null default now(),
  check (stops_at is null or stops_at > started_at)
);
create index on app_public.capture_takes (organization_id);
create index on app_public.capture_takes (project_id, started_at desc);
create index on app_public.capture_takes (project_id, created_at desc) where is_planned;
-- Lets the API list takes newest first
create index on app_public.capture_takes (started_at);
create index on app_public.capture_takes (started_by);
create index on app_public.capture_takes (stopped_by);
create index on app_public.capture_takes (cancelled_by);

comment on table app_public.capture_takes is
  E'One recording of a project: from its category''s schedule, planned by hand, or started by pressing Record.';
comment on column app_public.capture_takes.is_planned is
  E'Set by hand for the project''s service, in place of its category''s schedule.';

-- Members read. All writes go through /capture routes on the server.
alter table app_public.capture_takes enable row level security;

create policy select_for_org_member on app_public.capture_takes
  for select using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );

grant select on app_public.capture_takes to :DATABASE_VISITOR;

-- Any change in a project's recordings tells its remotes to fetch again
create trigger _500_gql_notify
  after insert or update or delete on app_public.capture_takes
  for each row execute procedure app_public.tg__graphql_subscription(
    'captureUpdate', 'graphql:capture:$1', 'project_id'
  );

--! split: 400-capture-schedule.sql
alter table app_public.categories
  add column capture_auto_record boolean not null default false,
  add column capture_lead_minutes integer not null default 15
    check (capture_lead_minutes between 0 and 240),
  add column capture_trail_minutes integer not null default 30
    check (capture_trail_minutes between 0 and 240);

comment on column app_public.categories.capture_auto_record is
  E'Record each project in this category at its time.';
comment on column app_public.categories.capture_lead_minutes is
  E'How many minutes before a project''s time recording starts.';
comment on column app_public.categories.capture_trail_minutes is
  E'How many minutes after a project ends recording carries on.';

grant
  insert(capture_auto_record, capture_lead_minutes, capture_trail_minutes),
  update(capture_auto_record, capture_lead_minutes, capture_trail_minutes)
  on app_public.categories to :DATABASE_VISITOR;

create function app_hidden.capture_window(project app_public.projects) returns tstzrange as $$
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
  join app_public.organizations o on o.id = project.organization_id
  where c.id = project.category_id and o.experimental_features_enabled;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_hidden.capture_window(app_public.projects) is
  E'When the project''s category records it, margins included. Null when it doesn''t.';

/*
 * The window the worker will still record. Null once it's over, or when
 * someone has dealt with it: planned it by hand, said not to record, or a
 * take already covers part of it (the worker's own, or an early Record press).
 */
create function app_hidden.auto_capture_window(project app_public.projects) returns tstzrange as $$
  select w
    from app_hidden.capture_window(project) w
   where upper(w) > now()
     and not exists (
       select 1 from app_public.capture_takes t
        where t.project_id = project.id
          and (
            t.is_planned
            or tstzrange(t.started_at, coalesce(t.stopped_at, t.stops_at)) && w
          )
     );
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_hidden.auto_capture_window(app_public.projects) is
  E'When the worker will record the project from its category. Null when it won''t.';

create function app_public.projects_auto_capture_starts_at(project app_public.projects)
returns timestamptz as $$
  select lower(app_hidden.auto_capture_window(project));
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

create function app_public.projects_auto_capture_stops_at(project app_public.projects)
returns timestamptz as $$
  select upper(app_hidden.auto_capture_window(project));
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_auto_capture_starts_at(app_public.projects) is
  E'When recording starts from the project''s category, if it will.';
comment on function app_public.projects_auto_capture_stops_at(app_public.projects) is
  E'When recording from the project''s category stops, if it will.';

create function app_public.projects_planned_capture_take(project app_public.projects)
returns app_public.capture_takes as $$
  select * from app_public.capture_takes t
   where t.project_id = project.id and t.is_planned
   order by t.created_at desc
   limit 1;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_planned_capture_take(app_public.projects) is
  E'The recording set by hand for this project, or its "don''t record", if there is one.';

create function app_public.projects_current_capture_take(project app_public.projects)
returns app_public.capture_takes as $$
  select * from app_public.capture_takes t
   where t.project_id = project.id
     and t.started_at <= now() and t.stopped_at is null and t.cancelled_at is null
     and (t.stops_at is null or t.stops_at > now())
   order by t.started_at
   limit 1;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_current_capture_take(app_public.projects) is
  E'The recording going on now, if there is one.';

--! split: 500-capture-actions.sql
-- Recording a project by hand: Record, Stop, changing when it stops, and
-- choosing how it's recorded. Each locks the project, so two people pressing
-- at once end up with one recording.

/*
 * Checks the signed-in user can record the project, and locks it. Not found
 * rather than denied, so it doesn't reveal the project exists.
 */
create function app_hidden.lock_project_for_capture(project_id uuid)
returns app_public.projects as $$
declare
  project app_public.projects;
begin
  select p.* into project
    from app_public.projects p
    join app_public.organizations o on o.id = p.organization_id
   where p.id = lock_project_for_capture.project_id
     and o.experimental_features_enabled
     and p.organization_id in (select app_public.current_user_member_organization_ids())
     for update of p;
  if project.id is null then
    raise exception 'Project not found' using errcode = 'NTFND';
  end if;
  return project;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

/* The take's project, locked, after the same check */
create function app_hidden.lock_take_for_capture(take_id uuid)
returns app_public.capture_takes as $$
declare
  take app_public.capture_takes;
begin
  select * into take from app_public.capture_takes t where t.id = take_id;
  if take.id is null then
    raise exception 'Recording not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(take.project_id);
  -- Again, now the project is locked
  select * into take from app_public.capture_takes t where t.id = take_id;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

create function app_public.start_capture(project_id uuid)
returns app_public.capture_takes as $$
declare
  project app_public.projects;
  take app_public.capture_takes;
begin
  project := app_hidden.lock_project_for_capture(project_id);
  -- One already recording is returned rather than starting a second
  take := app_public.projects_current_capture_take(project);
  if take.id is not null then
    return take;
  end if;
  insert into app_public.capture_takes (organization_id, project_id, started_by)
  values (project.organization_id, project.id, app_public.current_user_id())
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.start_capture(uuid) is
  E'Starts recording the project, or returns the recording already going.';

create function app_public.stop_capture(take_id uuid)
returns app_public.capture_takes as $$
declare
  take app_public.capture_takes;
begin
  take := app_hidden.lock_take_for_capture(take_id);
  update app_public.capture_takes t
     set stopped_at = now(), stopped_by = app_public.current_user_id()
   where t.id = take.id
     and t.started_at <= now() and t.stopped_at is null and t.cancelled_at is null
     and (t.stops_at is null or t.stops_at > now())
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.stop_capture(uuid) is
  E'Stops a recording. Does nothing if it has already stopped.';

create function app_public.extend_capture(take_id uuid, minutes integer default null)
returns app_public.capture_takes as $$
declare
  take app_public.capture_takes;
begin
  if minutes is not null and minutes not between 1 and 240 then
    raise exception 'Choose up to 4 hours' using errcode = 'CHECK';
  end if;
  take := app_hidden.lock_take_for_capture(take_id);
  if not (take.started_at <= now() and take.stopped_at is null
          and take.cancelled_at is null
          and (take.stops_at is null or take.stops_at > now())) then
    raise exception 'It''s not recording' using errcode = 'CHECK';
  end if;
  update app_public.capture_takes t
     set stops_at = case
       when minutes is null then null
       else coalesce(t.stops_at, now()) + make_interval(mins => minutes)
     end
   where t.id = take.id
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.extend_capture(uuid, integer) is
  E'Makes a recording stop `minutes` later, or only when someone presses Stop when `minutes` is left out.';

/*
 * How the project is recorded: times set by hand (`starts_at` and
 * `stops_at`), not at all (`off`), or from its category (neither). Each
 * replaces the last choice; recordings already made are kept.
 */
create function app_public.plan_capture(
  project_id uuid,
  starts_at timestamptz default null,
  stops_at timestamptz default null,
  off boolean default false
) returns void as $$
declare
  project app_public.projects;
begin
  if (starts_at is null) <> (stops_at is null)
     or (starts_at is not null and (stops_at <= starts_at or stops_at <= now())) then
    raise exception 'Choose an end after the start' using errcode = 'CHECK';
  end if;
  if off and starts_at is not null then
    raise exception 'Choose times or not recording, not both' using errcode = 'CHECK';
  end if;
  project := app_hidden.lock_project_for_capture(project_id);
  if (app_public.projects_current_capture_take(project)).id is not null then
    raise exception 'It''s already recording. Stop it or change when it stops instead.'
      using errcode = 'DUPOF';
  end if;

  delete from app_public.capture_takes t
   where t.project_id = project.id and t.is_planned
     and (t.cancelled_at is not null or t.started_at > now());
  -- What's left already recorded: keep it as a recording
  update app_public.capture_takes t set is_planned = false
   where t.project_id = project.id and t.is_planned;

  if off then
    insert into app_public.capture_takes
      (organization_id, project_id, is_planned, cancelled_at, cancelled_by)
    values (project.organization_id, project.id, true, now(), app_public.current_user_id());
  elsif starts_at is not null then
    insert into app_public.capture_takes
      (organization_id, project_id, started_by, started_at, stops_at, is_planned)
    values (project.organization_id, project.id, app_public.current_user_id(),
            starts_at, stops_at, true);
  end if;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.plan_capture(uuid, timestamptz, timestamptz, boolean) is
  E'Sets how the project is recorded: between `starts_at` and `stops_at`, not at all with `off`, or from its category with neither.';

grant execute on function app_public.start_capture(uuid) to :DATABASE_VISITOR;
grant execute on function app_public.stop_capture(uuid) to :DATABASE_VISITOR;
grant execute on function app_public.extend_capture(uuid, integer) to :DATABASE_VISITOR;
grant execute on function app_public.plan_capture(uuid, timestamptz, timestamptz, boolean) to :DATABASE_VISITOR;
