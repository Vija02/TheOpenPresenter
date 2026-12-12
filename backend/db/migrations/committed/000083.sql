--! Previous: sha1:8cc69aff01ac319c7f85750d720b1523871a0670
--! Hash: sha1:3bb26f35245d38ffa6aa115660fd868f98f3bb75

--! split: 100-reset.sql
-- Several recordings set by hand per project, each its own take. The
-- category's recording still happens unless someone skips it or another
-- recording covers the service itself. The stop time can be set directly, and
-- Record hands over to the next scheduled recording.

drop function if exists app_public.plan_capture(uuid, timestamptz, timestamptz, boolean);
drop function if exists app_public.projects_planned_capture_take(app_public.projects);
drop function if exists app_public.projects_planned_capture_takes(app_public.projects);
drop function if exists app_public.projects_auto_capture_skipped(app_public.projects);
drop function if exists app_public.projects_started_capture_takes(app_public.projects);
drop function if exists app_public.schedule_capture(uuid, timestamptz, timestamptz);
drop function if exists app_public.reschedule_capture(uuid, timestamptz, timestamptz);
drop function if exists app_public.unschedule_capture(uuid);
drop function if exists app_public.skip_auto_capture(uuid, boolean);
drop function if exists app_hidden.check_capture_times(uuid, uuid, timestamptz, timestamptz);
drop function if exists app_public.extend_capture(uuid, integer);
drop function if exists app_public.set_capture_stop(uuid, timestamptz);

--! split: 400-capture-reads.sql
-- What the remote shows and the worker records (drops live in 100-reset.sql)

comment on column app_public.capture_takes.is_planned is
  E'Set by hand ahead of time. With `cancelled_at`, it means "don''t record this project from its category" instead.';

/*
 * The window the worker will still record. Null once it's over, when someone
 * said not to record it from the category, or when another recording already
 * covers the service itself (one set by hand, an early Record press, or the
 * worker's own), or someone pressed Stop on one within it. One that only
 * reaches into the margins trims them instead.
 */
create or replace function app_hidden.auto_capture_window(project app_public.projects) returns tstzrange as $$
  with others as (
    select tstzrange(t.started_at, coalesce(t.stopped_at, t.stops_at)) as r,
           t.stopped_at is not null as stopped
      from app_public.capture_takes t
     where t.project_id = project.id and t.cancelled_at is null
  ),
  bounds as (
    select
      w,
      app_hidden.project_window(project) as core,
      greatest(lower(w), (
        select max(upper(o.r)) from others o
         where o.r && w and upper(o.r) <= lower(app_hidden.project_window(project))
      )) as lo,
      least(upper(w), (
        select min(lower(o.r)) from others o
         where o.r && w and lower(o.r) >= upper(app_hidden.project_window(project))
      )) as hi
    from app_hidden.capture_window(project) w
    where w is not null
  )
  select tstzrange(b.lo, b.hi)
    from bounds b
   where b.lo < b.hi
     and b.hi > now()
     and not exists (
       select 1 from others o
        where o.r && b.core or (o.stopped and o.r && b.w)
     )
     and not exists (
       select 1 from app_public.capture_takes t
        where t.project_id = project.id and t.is_planned and t.cancelled_at is not null
     );
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

create function app_public.projects_planned_capture_takes(project app_public.projects)
returns setof app_public.capture_takes as $$
  select * from app_public.capture_takes t
   where t.project_id = project.id
     and t.is_planned and t.cancelled_at is null
     and t.started_at > now()
   order by t.started_at;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_planned_capture_takes(app_public.projects) is
  E'Recordings set by hand that haven''t started yet, soonest first.';

create function app_public.projects_started_capture_takes(project app_public.projects)
returns setof app_public.capture_takes as $$
  select * from app_public.capture_takes t
   where t.project_id = project.id
     and t.cancelled_at is null
     and t.started_at <= now()
   order by t.started_at desc;
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_started_capture_takes(app_public.projects) is
  E'Recordings that have started, the latest first: the one going on now, then past ones.';

create function app_public.projects_auto_capture_skipped(project app_public.projects)
returns boolean as $$
  select exists (
    select 1 from app_public.capture_takes t
     where t.project_id = project.id and t.is_planned and t.cancelled_at is not null
  ) and coalesce(upper(app_hidden.capture_window(project)) > now(), false);
$$ language sql stable set search_path to pg_catalog, public, pg_temp;

comment on function app_public.projects_auto_capture_skipped(app_public.projects) is
  E'Someone said not to record this project from its category, and its time hasn''t passed.';

--! split: 900-capture-actions.sql
-- Scheduling, skipping and changing recordings by hand (drops live in
-- 100-reset.sql)

create function app_hidden.check_capture_times(
  project_id uuid,
  except_take_id uuid,
  starts_at timestamptz,
  stops_at timestamptz
) returns void as $$
begin
  if starts_at is null or stops_at is null
     or stops_at <= starts_at or stops_at <= now() then
    raise exception 'Choose an end after the start' using errcode = 'CHECK';
  end if;
  -- Longer can't be played back
  if stops_at - starts_at > interval '12 hours' then
    raise exception 'A recording can be up to 12 hours' using errcode = 'CHECK';
  end if;
  if exists (
    select 1 from app_public.capture_takes t
     where t.project_id = check_capture_times.project_id
       and t.id is distinct from except_take_id
       and t.cancelled_at is null
       and tstzrange(t.started_at, coalesce(t.stopped_at, t.stops_at))
           && tstzrange(check_capture_times.starts_at, check_capture_times.stops_at)
  ) then
    raise exception 'That overlaps another recording' using errcode = 'CHECK';
  end if;
end;
$$ language plpgsql stable set search_path to pg_catalog, public, pg_temp;

create function app_public.schedule_capture(
  project_id uuid,
  starts_at timestamptz,
  stops_at timestamptz
) returns app_public.capture_takes as $$
declare
  project app_public.projects;
  take app_public.capture_takes;
begin
  if starts_at < now() then
    raise exception 'Choose a start that hasn''t passed' using errcode = 'CHECK';
  end if;
  project := app_hidden.lock_project_for_capture(project_id);
  perform app_hidden.check_capture_times(project.id, null, starts_at, stops_at);
  insert into app_public.capture_takes
    (organization_id, project_id, started_by, started_at, stops_at, is_planned)
  values (project.organization_id, project.id, app_public.current_user_id(),
          starts_at, stops_at, true)
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.schedule_capture(uuid, timestamptz, timestamptz) is
  E'Schedules a recording of the project between `starts_at` and `stops_at`.';

create function app_public.reschedule_capture(
  take_id uuid,
  starts_at timestamptz,
  stops_at timestamptz
) returns app_public.capture_takes as $$
declare
  take app_public.capture_takes;
begin
  take := app_hidden.lock_take_for_capture(take_id);
  if take.started_at <= now() and take.stopped_at is null
     and take.cancelled_at is null
     and (take.stops_at is null or take.stops_at > now()) then
    raise exception 'It''s already recording. Change when it stops instead.'
      using errcode = 'CHECK';
  end if;
  if not take.is_planned or take.cancelled_at is not null
     or take.started_at <= now() then
    raise exception 'That recording isn''t scheduled any more'
      using errcode = 'CHECK';
  end if;
  if starts_at < now() then
    raise exception 'Choose a start that hasn''t passed' using errcode = 'CHECK';
  end if;
  perform app_hidden.check_capture_times(take.project_id, take.id, starts_at, stops_at);
  update app_public.capture_takes t
     set started_at = starts_at, stops_at = reschedule_capture.stops_at
   where t.id = take.id
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.reschedule_capture(uuid, timestamptz, timestamptz) is
  E'Moves a scheduled recording that hasn''t started yet.';

create function app_public.unschedule_capture(take_id uuid) returns void as $$
declare
  take app_public.capture_takes;
begin
  take := app_hidden.lock_take_for_capture(take_id);
  if take.started_at <= now() and take.stopped_at is null
     and take.cancelled_at is null
     and (take.stops_at is null or take.stops_at > now()) then
    raise exception 'It''s already recording. Press Stop instead.'
      using errcode = 'CHECK';
  end if;
  if not take.is_planned or take.cancelled_at is not null
     or take.started_at <= now() then
    raise exception 'That recording isn''t scheduled any more'
      using errcode = 'CHECK';
  end if;
  delete from app_public.capture_takes t where t.id = take.id;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.unschedule_capture(uuid) is
  E'Removes a scheduled recording that hasn''t started yet.';

create function app_public.skip_auto_capture(project_id uuid, skip boolean default true)
returns void as $$
declare
  project app_public.projects;
begin
  project := app_hidden.lock_project_for_capture(project_id);
  delete from app_public.capture_takes t
   where t.project_id = project.id and t.is_planned and t.cancelled_at is not null;
  if skip then
    insert into app_public.capture_takes
      (organization_id, project_id, is_planned, cancelled_at, cancelled_by)
    values (project.organization_id, project.id, true, now(), app_public.current_user_id());
  end if;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.skip_auto_capture(uuid, boolean) is
  E'Stops the project''s category from recording it, or with `skip` false lets it again.';

grant execute on function app_public.schedule_capture(uuid, timestamptz, timestamptz) to :DATABASE_VISITOR;
grant execute on function app_public.reschedule_capture(uuid, timestamptz, timestamptz) to :DATABASE_VISITOR;
grant execute on function app_public.unschedule_capture(uuid) to :DATABASE_VISITOR;
grant execute on function app_public.skip_auto_capture(uuid, boolean) to :DATABASE_VISITOR;

create function app_public.set_capture_stop(take_id uuid, stops_at timestamptz default null)
returns app_public.capture_takes as $$
declare
  take app_public.capture_takes;
begin
  take := app_hidden.lock_take_for_capture(take_id);
  if not (take.started_at <= now() and take.stopped_at is null
          and take.cancelled_at is null
          and (take.stops_at is null or take.stops_at > now())) then
    raise exception 'It''s not recording' using errcode = 'CHECK';
  end if;
  if stops_at is not null then
    if stops_at <= now() then
      raise exception 'Choose a time that hasn''t passed' using errcode = 'CHECK';
    end if;
    perform app_hidden.check_capture_times(take.project_id, take.id, take.started_at, stops_at);
  elsif exists (
    select 1 from app_public.capture_takes t
     where t.project_id = take.project_id and t.id <> take.id
       and t.cancelled_at is null and t.started_at > now()
  ) then
    raise exception 'Another recording is scheduled after this one. Choose when it stops instead.'
      using errcode = 'CHECK';
  end if;
  update app_public.capture_takes t
     set stops_at = set_capture_stop.stops_at
   where t.id = take.id
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

comment on function app_public.set_capture_stop(uuid, timestamptz) is
  E'Changes when a recording stops, or with `stops_at` left out, makes it go on until someone presses Stop.';

grant execute on function app_public.set_capture_stop(uuid, timestamptz) to :DATABASE_VISITOR;

/*
 * Record runs until someone presses Stop, or until the next scheduled
 * recording starts, which then takes over.
 */
create or replace function app_public.start_capture(project_id uuid)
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
  insert into app_public.capture_takes (organization_id, project_id, started_by, stops_at)
  values (project.organization_id, project.id, app_public.current_user_id(), (
    select min(t.started_at) from app_public.capture_takes t
     where t.project_id = project.id and t.cancelled_at is null and t.started_at > now()
  ))
  returning * into take;
  return take;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;
