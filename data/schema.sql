--
-- PostgreSQL database dump
--

\restrict e4qBCrHfDD44mCAKRj1oJBKEakODqCevmrl0LG1CQhwvUsX9SfqhDMuajAWNc7S

-- Dumped from database version 17.0 (Debian 17.0-1.pgdg120+1)
-- Dumped by pg_dump version 18.6

SET statement_timeout = 0;
SET lock_timeout = 0;
SET idle_in_transaction_session_timeout = 0;
SET transaction_timeout = 0;
SET client_encoding = 'UTF8';
SET standard_conforming_strings = on;
SELECT pg_catalog.set_config('search_path', '', false);
SET check_function_bodies = false;
SET xmloption = content;
SET client_min_messages = warning;
SET row_security = off;

--
-- Name: app_hidden; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA app_hidden;


--
-- Name: app_private; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA app_private;


--
-- Name: app_public; Type: SCHEMA; Schema: -; Owner: -
--

CREATE SCHEMA app_public;


--
-- Name: public; Type: SCHEMA; Schema: -; Owner: -
--

-- *not* creating schema, since initdb creates it


--
-- Name: citext; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS citext WITH SCHEMA public;


--
-- Name: EXTENSION citext; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION citext IS 'data type for case-insensitive character strings';


--
-- Name: pg_uuidv7; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pg_uuidv7 WITH SCHEMA public;


--
-- Name: EXTENSION pg_uuidv7; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pg_uuidv7 IS 'pg_uuidv7: create UUIDv7 values in postgres';


--
-- Name: pgcrypto; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS pgcrypto WITH SCHEMA public;


--
-- Name: EXTENSION pgcrypto; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION pgcrypto IS 'cryptographic functions';


--
-- Name: uuid-ossp; Type: EXTENSION; Schema: -; Owner: -
--

CREATE EXTENSION IF NOT EXISTS "uuid-ossp" WITH SCHEMA public;


--
-- Name: EXTENSION "uuid-ossp"; Type: COMMENT; Schema: -; Owner: -
--

COMMENT ON EXTENSION "uuid-ossp" IS 'generate universally unique identifiers (UUIDs)';


--
-- Name: client_plugin_build_status; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.client_plugin_build_status AS ENUM (
    'pending',
    'built',
    'failed'
);


--
-- Name: client_plugin_review_status; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.client_plugin_review_status AS ENUM (
    'draft',
    'pending',
    'approved',
    'rejected'
);


--
-- Name: client_plugin_visibility; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.client_plugin_visibility AS ENUM (
    'private',
    'unlisted',
    'public'
);


--
-- Name: cloud_sync_item_status; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.cloud_sync_item_status AS ENUM (
    'pending',
    'syncing',
    'synced',
    'failed'
);


--
-- Name: cloud_sync_run_status; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.cloud_sync_run_status AS ENUM (
    'pending',
    'in_progress',
    'completed',
    'failed'
);


--
-- Name: cloud_sync_trigger; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.cloud_sync_trigger AS ENUM (
    'start',
    'manual',
    'schedule',
    'local_change',
    'local_media_change',
    'cloud_change',
    'cloud_media_change',
    'reconnect'
);


--
-- Name: email_category; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.email_category AS ENUM (
    'onboarding',
    'product_updates',
    'tips',
    'summaries',
    'reminders',
    'feedback'
);


--
-- Name: TYPE email_category; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TYPE app_public.email_category IS 'Kinds of optional email a user can unsubscribe from.';


--
-- Name: invitation_preview; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.invitation_preview AS (
	organization_name text,
	email public.citext,
	has_account boolean
);


--
-- Name: organization_billing_info; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.organization_billing_info AS (
	plan text,
	subscription_status text,
	current_period_end timestamp with time zone,
	subscribed_room_count integer,
	billing_interval text,
	cancel_at_period_end boolean,
	cancel_at timestamp with time zone,
	lifetime_room_count integer,
	effective_room_count integer,
	is_sponsored boolean
);


--
-- Name: organization_type; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.organization_type AS ENUM (
    'church',
    'venue'
);


--
-- Name: screen_by_code_result; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_by_code_result AS (
	organization_slug public.citext,
	screen_slug public.citext
);


--
-- Name: screen_control_request_status; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_control_request_status AS ENUM (
    'pending',
    'approved',
    'denied'
);


--
-- Name: screen_control_request_type; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_control_request_type AS ENUM (
    'acquire',
    'takeover'
);


--
-- Name: screen_guest_session_kind; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_guest_session_kind AS ENUM (
    'anon',
    'registered'
);


--
-- Name: screen_idle_policy; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_idle_policy AS ENUM (
    'do_nothing',
    'unassign'
);


--
-- Name: screen_login_info; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_login_info AS (
	organization_id uuid,
	organization_name text,
	organization_slug text,
	screen_id uuid,
	screen_name text,
	screen_slug text,
	allows_anon boolean,
	allows_registered boolean
);


--
-- Name: screen_on_empty_policy; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_on_empty_policy AS ENUM (
    'allow',
    'request'
);


--
-- Name: screen_on_takeover_policy; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.screen_on_takeover_policy AS ENUM (
    'allow',
    'request',
    'timer'
);


--
-- Name: sponsorship_application_summary; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.sponsorship_application_summary AS (
	status text,
	submitted_at timestamp with time zone,
	decided_at timestamp with time zone
);


--
-- Name: video_transcode_stage; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.video_transcode_stage AS ENUM (
    'pending',
    'downloading',
    'transcoding',
    'uploading',
    'finalizing',
    'completed'
);


--
-- Name: video_transcode_status; Type: TYPE; Schema: app_public; Owner: -
--

CREATE TYPE app_public.video_transcode_status AS ENUM (
    'pending',
    'processing',
    'completed',
    'failed'
);


SET default_tablespace = '';

SET default_table_access_method = heap;

--
-- Name: projects; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.projects (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    creator_user_id uuid,
    slug public.citext NOT NULL,
    document bytea,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    name text DEFAULT ''::text NOT NULL,
    target_date timestamp with time zone,
    category_id uuid,
    cloud_connection_id uuid,
    cloud_last_updated timestamp with time zone,
    cloud_should_sync boolean,
    cloud_project_id uuid,
    is_public boolean DEFAULT false,
    is_temporary boolean DEFAULT false NOT NULL,
    target_time time without time zone,
    deleted_at timestamp with time zone,
    CONSTRAINT projects_target_time_needs_date CHECK (((target_time IS NULL) OR (target_date IS NOT NULL)))
);


--
-- Name: TABLE projects; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.projects IS '@omit delete';


--
-- Name: COLUMN projects.is_temporary; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.projects.is_temporary IS 'True when this project was created up by a screen guest user';


--
-- Name: COLUMN projects.target_time; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.projects.target_time IS 'When on `target_date` it starts, as wall-clock time in the church''s own zone. Null for a day only.';


--
-- Name: COLUMN projects.deleted_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.projects.deleted_at IS '@omit
When it was deleted. Only a project with a recording is kept, so the recording still plays; it is hidden everywhere else.';


--
-- Name: auto_capture_take_id(app_public.projects); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.auto_capture_take_id(project app_public.projects) RETURNS uuid
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select md5(
    coalesce(project.cloud_project_id, project.id)::text
      || '/' || to_char(project.target_date at time zone 'UTC', 'YYYY-MM-DD')
      || '/' || coalesce(to_char(coalesce(project.target_time, c.start_time), 'HH24:MI:SS'), '')
  )::uuid
  from app_public.categories c
  where c.id = project.category_id;
$$;


--
-- Name: auto_capture_window(app_public.projects); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.auto_capture_window(project app_public.projects) RETURNS tstzrange
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION auto_capture_window(project app_public.projects); Type: COMMENT; Schema: app_hidden; Owner: -
--

COMMENT ON FUNCTION app_hidden.auto_capture_window(project app_public.projects) IS 'When the worker will record the project from its category. Null when it won''t.';


--
-- Name: capture_window(app_public.projects); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.capture_window(project app_public.projects) RETURNS tstzrange
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION capture_window(project app_public.projects); Type: COMMENT; Schema: app_hidden; Owner: -
--

COMMENT ON FUNCTION app_hidden.capture_window(project app_public.projects) IS 'When the project''s category records it, margins included. Null when it doesn''t.';


--
-- Name: check_capture_times(uuid, uuid, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.check_capture_times(project_id uuid, except_take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) RETURNS void
    LANGUAGE plpgsql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: claim_capture_source(uuid, uuid, text, text, text); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.claim_capture_source(organization_id uuid, project_id uuid, device_key text, label text, kind text DEFAULT 'camera'::text) RETURNS text
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  claimed_id uuid;
  secret text := encode(gen_random_bytes(32), 'hex');
begin
  if length(device_key) not between 8 and 64 then
    raise exception 'Invalid device' using errcode = 'CHECK';
  end if;
  if length(trim(label)) not between 1 and 100 then
    raise exception 'Give it a name of up to 100 characters' using errcode = 'CHECK';
  end if;
  -- A removed camera starts afresh; otherwise it keeps its name and on/off
  insert into app_public.capture_sources as s
    (organization_id, project_id, device_key, label, kind)
  values (
    claim_capture_source.organization_id, claim_capture_source.project_id,
    claim_capture_source.device_key, trim(claim_capture_source.label),
    claim_capture_source.kind
  )
  on conflict on constraint capture_sources_project_id_device_key_key do update set
    label = case when s.removed_at is null then s.label else excluded.label end,
    is_enabled = s.is_enabled or s.removed_at is not null,
    removed_at = null
  returning s.id into claimed_id;
  insert into app_private.capture_source_secrets (source_id, secret_hash)
  values (claimed_id, encode(digest(secret, 'sha256'), 'hex'))
  on conflict on constraint capture_source_secrets_pkey do update set
    secret_hash = excluded.secret_hash, last_seen_at = now();
  return claimed_id || ':' || secret;
end;
$$;


--
-- Name: copy_project_content(uuid, uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.copy_project_content(p_from uuid, p_to uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: is_font_of_organization(uuid, uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.is_font_of_organization(media_id uuid, organization_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
    from app_public.medias m
    join app_public.media_font_metadata f on f.font_media_id = m.id
    where m.id = is_font_of_organization.media_id
      and m.organization_id = is_font_of_organization.organization_id
  );
$$;


--
-- Name: lock_project_for_capture(uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.lock_project_for_capture(project_id uuid) RETURNS app_public.projects
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: lock_project_for_capture_source(uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.lock_project_for_capture_source(project_id uuid) RETURNS app_public.projects
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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


--
-- Name: capture_takes; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.capture_takes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    project_id uuid NOT NULL,
    started_by uuid,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    stops_at timestamp with time zone,
    stopped_by uuid,
    stopped_at timestamp with time zone,
    cancelled_by uuid,
    cancelled_at timestamp with time zone,
    is_planned boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT capture_takes_check CHECK (((stops_at IS NULL) OR (stops_at > started_at)))
);


--
-- Name: TABLE capture_takes; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.capture_takes IS '@cloudSync
@cloudSyncConflict cloudWins
@omit create,update,delete
One recording of a project: from its category''s schedule, planned by hand, or started by pressing Record.';


--
-- Name: COLUMN capture_takes.is_planned; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_takes.is_planned IS 'Set by hand ahead of time. With `cancelled_at`, it means "don''t record this project from its category" instead.';


--
-- Name: lock_take_for_capture(uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.lock_take_for_capture(take_id uuid) RETURNS app_public.capture_takes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: organization_id_by_slug(text); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.organization_id_by_slug(p_slug text) RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select id from app_public.organizations where slug = p_slug;
$$;


--
-- Name: organization_plan(uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.organization_plan(org_id uuid) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select case
    when coalesce(current_setting('app.billing_enabled', true), '') <> 'on' then (
      select c.cloud_plan from app_public.cloud_connections c
      where c.organization_id = org_id and c.target_organization_slug is not null
    )
    when exists (
      select 1 from app_private.organization_billing b
      where b.organization_id = org_id
        and (coalesce(b.lifetime_room_count, 0) > 0 or coalesce(b.plan, 'free') <> 'free')
    ) then 'business'
    when exists (
      select 1 from app_private.organization_sponsorships s
      where s.organization_id = org_id and s.ended_at is null
    ) then 'business'
    else 'free'
  end;
$$;


--
-- Name: organization_screen_limit(uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.organization_screen_limit(org_id uuid) RETURNS integer
    LANGUAGE sql STABLE
    AS $$
  select case app_hidden.organization_plan(org_id)
    when 'free' then 3
  end;
$$;


--
-- Name: project_in_organization(uuid, uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.project_in_organization(project_id uuid, organization_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from app_public.projects p
     where p.id = project_in_organization.project_id
       and p.organization_id = project_in_organization.organization_id
  );
$$;


--
-- Name: project_window(app_public.projects); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.project_window(project app_public.projects) RETURNS tstzrange
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION project_window(project app_public.projects); Type: COMMENT; Schema: app_hidden; Owner: -
--

COMMENT ON FUNCTION app_hidden.project_window(project app_public.projects) IS 'When a project runs: its day and time (else its category''s start time) in the organization''s zone, for the category''s length.';


--
-- Name: restore_project(uuid, uuid); Type: FUNCTION; Schema: app_hidden; Owner: -
--

CREATE FUNCTION app_hidden.restore_project(project_id uuid, organization_id uuid) RETURNS boolean
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  update app_public.projects p set deleted_at = null
   where p.id = restore_project.project_id
     and p.organization_id = restore_project.organization_id
     and p.organization_id in (select app_public.current_user_member_organization_ids())
     and p.deleted_at is not null
  returning true;
$$;


--
-- Name: organization_sponsorships; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.organization_sponsorships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    review_at timestamp with time zone NOT NULL,
    ended_at timestamp with time zone,
    note text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_sponsorships_check CHECK ((review_at > started_at)),
    CONSTRAINT organization_sponsorships_check1 CHECK (((ended_at IS NULL) OR (ended_at >= started_at)))
);


--
-- Name: TABLE organization_sponsorships; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.organization_sponsorships IS 'Free Cloud plan granted to small churches. `review_at` is when we want to check in on it again; the sponsorship keeps working past that date until `ended_at` is set.';


--
-- Name: approve_sponsorship_application(uuid, interval, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.approve_sponsorship_application(application_id uuid, review_after interval DEFAULT '1 year'::interval, note text DEFAULT NULL::text) RETURNS app_private.organization_sponsorships
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_app app_private.sponsorship_applications;
  v_slug citext;
  v_row app_private.organization_sponsorships;
begin
  select * into v_app from app_private.sponsorship_applications where id = application_id;
  if v_app.id is null then
    raise exception 'No application with id "%"', application_id using errcode = 'NTFND';
  end if;
  if v_app.status <> 'pending' then
    raise exception 'Application is already %', v_app.status using errcode = 'DUPOF';
  end if;

  select slug into v_slug from app_public.organizations where id = v_app.organization_id;

  v_row := app_private.grant_sponsorship(
    v_slug,
    review_after,
    coalesce(note, 'Applied with ~' || v_app.weekly_attendance || ' weekly attendance')
  );

  update app_private.sponsorship_applications
  set status = 'approved', decided_at = now(), decision_note = note
  where id = application_id;

  return v_row;
end;
$$;


--
-- Name: assert_valid_password(text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.assert_valid_password(new_password text) RETURNS void
    LANGUAGE plpgsql
    AS $$
begin
end;
$$;


--
-- Name: attach_cloud_sync_hints(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.attach_cloud_sync_hints() RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
declare
  v_table record;
begin
  for v_table in
    select n.nspname as schema_name, c.relname as table_name, (
      select a.attname from pg_constraint con
      join pg_attribute a on a.attrelid = c.oid and a.attnum = con.conkey[1]
      where con.conrelid = c.oid and con.contype = 'f'
        and con.confrelid = 'app_public.organizations'::regclass
        and cardinality(con.conkey) = 1
      limit 1
    ) as organization_column
    from pg_class c
    join pg_namespace n on n.oid = c.relnamespace
    where c.relkind = 'r'
      and (n.nspname like 'plugin\_%' or n.nspname = 'app_public')
      and obj_description(c.oid, 'pg_class') ~ '(^|\s)@cloudSync(\s|$)'
      and not exists (
        select 1 from pg_trigger t
        where t.tgrelid = c.oid and t.tgname = '_900_cloud_sync_hint'
      )
  loop
    -- The sync refuses such a table too.
    continue when v_table.organization_column is null;
    execute format(
      'create trigger _900_cloud_sync_hint
         after insert or update or delete on %I.%I
         for each row execute procedure app_private.tg__cloud_sync_hint(%L)',
      v_table.schema_name, v_table.table_name, v_table.organization_column
    );
  end loop;
end;
$_$;


--
-- Name: screen_guest_sessions; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.screen_guest_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    screen_id uuid NOT NULL,
    organization_id uuid NOT NULL,
    screen_guest_id uuid,
    display_name text,
    kind app_public.screen_guest_session_kind NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '24:00:00'::interval) NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: authenticate_screen_guest(uuid, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.authenticate_screen_guest(p_screen_id uuid, p_secret text) RETURNS app_public.screen_guest_sessions
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_screen app_public.screens;
  v_entry app_public.screen_guests;
  v_session app_public.screen_guest_sessions;
begin
  select * into v_screen
  from app_public.screens
  where id = p_screen_id;

  if v_screen is null then
    raise exception 'Screen not found' using errcode = 'NTFND';
  end if;

  if not v_screen.registered_guest_enabled then
    raise exception 'This screen does not accept registered guests' using errcode = 'DENID';
  end if;

  -- Try passcode first (stronger credential).
  select * into v_entry
  from app_public.screen_guests
  where organization_id = v_screen.organization_id
    and is_active
    and (expires_at is null or expires_at > now())
    and passcode_hash = crypt(p_secret, passcode_hash)
  limit 1;

  if v_entry is null and coalesce(p_secret, '') <> '' then
    select * into v_entry
    from app_public.screen_guests
    where organization_id = v_screen.organization_id
      and is_active
      and (expires_at is null or expires_at > now())
      and email is not null
      and lower(email) = lower(p_secret)
    limit 1;
  end if;

  if v_entry is null then
    raise exception 'Unrecognized email or passcode' using errcode = 'CREDS';
  end if;

  insert into app_public.screen_guest_sessions
    (screen_id, organization_id, kind, display_name, screen_guest_id)
  values
    (p_screen_id, v_screen.organization_id, 'registered', v_entry.display_name, v_entry.id)
  on conflict (screen_id, screen_guest_id) where screen_guest_id is not null
  do update set
    display_name = excluded.display_name,
    last_seen_at = now()
  returning * into v_session;

  return v_session;
end;
$$;


--
-- Name: claim_unverified_account(uuid, public.citext); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.claim_unverified_account(f_user_id uuid, f_email public.citext) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  update app_public.user_emails
    set is_verified = true, is_primary = true
    where user_id = f_user_id and email = f_email;

  update app_private.user_secrets
    set
      password_reset_required = password_hash is not null,
      reset_password_token = null,
      reset_password_token_generated = null,
      delete_account_token = null,
      delete_account_token_generated = null
    where user_id = f_user_id;

  delete from app_private.sessions where user_id = f_user_id;
end;
$$;


--
-- Name: current_session_can_control_screen(uuid); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.current_session_can_control_screen(p_screen_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select
    exists(
      select 1 from app_public.screens s
      where s.id = p_screen_id
        and s.organization_id in (select app_public.current_user_member_organization_ids())
    )
    or
    exists(
      select 1 from app_public.screen_active_controllers ac
      where ac.screen_id = p_screen_id
        and ac.screen_guest_session_id = app_public.current_screen_guest_session_id()
    );
$$;


--
-- Name: sponsorship_applications; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.sponsorship_applications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid,
    weekly_attendance integer NOT NULL,
    about_church text NOT NULL,
    intended_use text,
    status text DEFAULT 'pending'::text NOT NULL,
    decision_note text,
    decided_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT sponsorship_applications_about_church_check CHECK (((length(TRIM(BOTH FROM about_church)) >= 1) AND (length(TRIM(BOTH FROM about_church)) <= 2000))),
    CONSTRAINT sponsorship_applications_intended_use_check CHECK (((intended_use IS NULL) OR (length(intended_use) <= 2000))),
    CONSTRAINT sponsorship_applications_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'approved'::text, 'declined'::text]))),
    CONSTRAINT sponsorship_applications_weekly_attendance_check CHECK (((weekly_attendance > 0) AND (weekly_attendance < 100000)))
);


--
-- Name: decline_sponsorship_application(uuid, text, boolean); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.decline_sponsorship_application(application_id uuid, note text DEFAULT NULL::text, send_email boolean DEFAULT true) RETURNS app_private.sponsorship_applications
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_app app_private.sponsorship_applications;
begin
  update app_private.sponsorship_applications
  set status = 'declined', decided_at = now(), decision_note = note
  where id = application_id and status = 'pending'
  returning * into v_app;

  if v_app.id is null then
    raise exception 'No pending application with id "%"', application_id using errcode = 'NTFND';
  end if;

  if send_email then
    perform graphile_worker.add_job(
      'sponsorship_applications__send_declined',
      json_build_object('id', v_app.id)
    );
  end if;

  return v_app;
end;
$$;


--
-- Name: end_sponsorship(public.citext, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.end_sponsorship(org_slug public.citext, note text DEFAULT NULL::text) RETURNS app_private.organization_sponsorships
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_row app_private.organization_sponsorships;
begin
  update app_private.organization_sponsorships s
  set
    ended_at = now(),
    note = case
      when end_sponsorship.note is null then s.note
      when s.note is null then end_sponsorship.note
      else s.note || E'\n' || end_sponsorship.note
    end,
    updated_at = now()
  from app_public.organizations o
  where o.id = s.organization_id
    and o.slug = org_slug
    and s.ended_at is null
  returning s.* into v_row;

  if v_row.id is null then
    raise exception 'Organization "%" has no active sponsorship', org_slug using errcode = 'NTFND';
  end if;

  return v_row;
end;
$$;


--
-- Name: organizations; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organizations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    slug public.citext NOT NULL,
    name text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    is_public boolean DEFAULT false,
    organization_type app_public.organization_type DEFAULT 'venue'::app_public.organization_type NOT NULL,
    experimental_features_enabled boolean DEFAULT false NOT NULL,
    is_practice boolean DEFAULT false NOT NULL,
    time_zone text DEFAULT 'UTC'::text NOT NULL
);


--
-- Name: COLUMN organizations.organization_type; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organizations.organization_type IS 'The kind of organization this is (e.g. church, venue)';


--
-- Name: COLUMN organizations.experimental_features_enabled; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organizations.experimental_features_enabled IS 'Whether an organization has enabled experimental features.';


--
-- Name: COLUMN organizations.is_practice; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organizations.is_practice IS 'A private space made during onboarding for the user to try things in.';


--
-- Name: COLUMN organizations.time_zone; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organizations.time_zone IS 'IANA time zone, e.g. `Europe/London`. Wall-clock times like a category''s start time are in this zone.';


--
-- Name: ensure_practice_organization(uuid); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.ensure_practice_organization(user_id uuid) RETURNS app_public.organizations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_org app_public.organizations;
begin
  -- Two joins at once would otherwise both see none and make two
  perform 1 from app_public.users where id = ensure_practice_organization.user_id for update;

  select o.* into v_org
    from app_public.organizations o
    join app_public.organization_memberships m on m.organization_id = o.id
    where m.user_id = ensure_practice_organization.user_id and o.is_practice
    limit 1;
  if found then
    return v_org;
  end if;

  -- Church, so every feature is there to try; categories come from their first service
  perform set_config('app.skip_default_categories', 'on', true);
  insert into app_public.organizations (slug, name, organization_type, is_public, is_practice)
    values (
      'practice-space-' || substr(md5(gen_random_uuid()::text), 1, 8),
      'Practice space',
      'church',
      false,
      true
    )
    returning * into v_org;
  perform set_config('app.skip_default_categories', '', true);
  insert into app_public.organization_memberships (organization_id, user_id, is_owner, is_billing_contact)
    values (v_org.id, ensure_practice_organization.user_id, true, true);
  return v_org;
end;
$$;


--
-- Name: generate_screen_code(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.generate_screen_code() RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  -- Crockford-style alphabet minus U (kept simple): no 0, 1, I, L, O.
  v_chars constant text := '23456789ABCDEFGHJKMNPQRSTUVWXYZ';
  v_len   constant int  := length(v_chars);
  v_code  text;
  v_tries int := 0;
begin
  loop
    v_code := '';
    for _i in 1..4 loop
      v_code := v_code || substr(v_chars, 1 + floor(random() * v_len)::int, 1);
    end loop;
    exit when not exists (select 1 from app_public.screens where code = v_code);
    v_tries := v_tries + 1;
    if v_tries > 1000 then
      raise exception 'Unable to generate unique screen code after 1000 attempts';
    end if;
  end loop;
  return v_code;
end;
$$;


--
-- Name: generate_unique_username(text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.generate_unique_username(base text) RETURNS public.citext
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_username citext = base;
begin
  if v_username is null then
    v_username = 'user';
  end if;

  v_username = regexp_replace(v_username, '^[^a-z]+', '', 'gi');
  v_username = regexp_replace(v_username, '[^a-z0-9]+', '_', 'gi');

  if v_username is null or length(v_username) < 3 then
    v_username = 'user';
  end if;

  if length(v_username) > 20 then
    v_username = substring(v_username from 1 for 20);
  end if;

  select (
    case
    when i = 0 then v_username
    else v_username || i::text
    end
  ) into v_username from generate_series(0, 1000) i
  where not exists(
    select 1
    from app_public.users
    where users.username = (
      case
      when i = 0 then v_username
      else v_username || i::text
      end
    )
  )
  limit 1;

  return v_username;
end;
$$;


--
-- Name: FUNCTION generate_unique_username(base text); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.generate_unique_username(base text) IS 'Sanitises the given string into a valid username, appending a discriminator if needed to make it unique.';


--
-- Name: grant_sponsorship(public.citext, interval, text, boolean); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.grant_sponsorship(org_slug public.citext, review_after interval DEFAULT '1 year'::interval, note text DEFAULT NULL::text, send_email boolean DEFAULT false) RETURNS app_private.organization_sponsorships
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_org_id uuid;
  v_row app_private.organization_sponsorships;
begin
  select id into v_org_id from app_public.organizations where slug = org_slug;
  if v_org_id is null then
    raise exception 'No organization with slug "%"', org_slug using errcode = 'NTFND';
  end if;

  if exists (
    select 1 from app_private.organization_sponsorships
    where organization_id = v_org_id and ended_at is null
  ) then
    raise exception 'Organization "%" is already sponsored; use renew_sponsorship instead', org_slug
      using errcode = 'DUPOF';
  end if;

  insert into app_private.organization_sponsorships (organization_id, review_at, note)
  values (v_org_id, now() + review_after, grant_sponsorship.note)
  returning * into v_row;

  if send_email then
    perform graphile_worker.add_job(
      'organization_sponsorships__send_approved',
      json_build_object('id', v_row.id)
    );
  end if;

  return v_row;
end;
$$;


--
-- Name: users; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.users (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    username public.citext NOT NULL,
    name text,
    avatar_url text,
    is_admin boolean DEFAULT false NOT NULL,
    is_verified boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    onboarding_data jsonb DEFAULT '{}'::jsonb NOT NULL,
    CONSTRAINT users_avatar_url_check CHECK ((avatar_url ~ '^https?://[^/]+'::text)),
    CONSTRAINT users_username_check CHECK (((length((username)::text) >= 2) AND (length((username)::text) <= 24) AND (username OPERATOR(public.~) '^[a-zA-Z]([_]?[a-zA-Z0-9])+$'::public.citext)))
);


--
-- Name: TABLE users; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.users IS 'A user who can log in to the application.';


--
-- Name: COLUMN users.id; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.users.id IS 'Unique identifier for the user.';


--
-- Name: COLUMN users.username; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.users.username IS 'Public-facing username (or ''handle'') of the user.';


--
-- Name: COLUMN users.name; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.users.name IS 'Public-facing name (or pseudonym) of the user.';


--
-- Name: COLUMN users.avatar_url; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.users.avatar_url IS 'Optional avatar URL.';


--
-- Name: COLUMN users.is_admin; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.users.is_admin IS 'If true, the user has elevated privileges.';


--
-- Name: COLUMN users.onboarding_data; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.users.onboarding_data IS 'Answers given during onboarding, and which steps are done.';


--
-- Name: link_or_register_user(uuid, character varying, character varying, json, json); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.link_or_register_user(f_user_id uuid, f_service character varying, f_identifier character varying, f_profile json, f_auth_details json) RETURNS app_public.users
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_matched_user_id uuid;
  v_matched_authentication_id uuid;
  v_email citext;
  v_email_verified boolean;
  v_name text;
  v_avatar_url text;
  v_user app_public.users;
  v_user_email app_public.user_emails;
  v_unverified_user_ids uuid[];
begin
  -- See if a user account already matches these details
  select id, user_id
    into v_matched_authentication_id, v_matched_user_id
    from app_public.user_authentications
    where service = f_service
    and identifier = f_identifier
    limit 1;

  if v_matched_user_id is not null and f_user_id is not null and v_matched_user_id <> f_user_id then
    raise exception 'A different user already has this account linked.' using errcode = 'TAKEN';
  end if;

  v_email = f_profile ->> 'email';
  v_email_verified = coalesce((f_profile ->> 'email_verified')::boolean, false);
  v_name := f_profile ->> 'name';
  v_avatar_url := f_profile ->> 'avatar_url';

  if v_matched_authentication_id is null then
    if f_user_id is not null then
      -- Link new account to logged in user account
      if not exists(select 1 from app_public.users where id = f_user_id and is_verified is true) then
        if v_email_verified and exists(
          select 1 from app_public.user_emails where user_id = f_user_id and email = v_email
        ) then
          update app_public.user_emails
            set is_verified = true, is_primary = true
            where user_id = f_user_id and email = v_email;
        else
          raise exception 'Please verify your email before connecting other sign in methods.' using errcode = 'VRFY3';
        end if;
      end if;
      v_matched_user_id = f_user_id;
    elsif v_email is not null and v_email_verified then
      -- See if the email is registered
      select * into v_user_email from app_public.user_emails where email = v_email and is_verified is true;
      if v_user_email is not null then
        -- User exists!
        v_matched_user_id = v_user_email.user_id;
      else
        select array_agg(distinct user_id) into v_unverified_user_ids
          from app_public.user_emails where email = v_email;
        if v_unverified_user_ids is not null then
          if array_length(v_unverified_user_ids, 1) > 1 or exists(
            select 1 from app_public.user_emails
              where user_id = v_unverified_user_ids[1] and (is_verified is true or email <> v_email)
          ) or exists(
            select 1 from app_public.user_authentications
              where user_id = v_unverified_user_ids[1]
          ) then
            raise exception 'An account with this email already exists. Sign in with your password, then connect this account from your settings.' using errcode = 'EMLNK';
          end if;
          perform app_private.claim_unverified_account(v_unverified_user_ids[1], v_email);
          v_matched_user_id = v_unverified_user_ids[1];
        end if;
      end if;
    end if;

    if v_matched_user_id is not null then
      insert into app_public.user_authentications (user_id, service, identifier, details) values
        (v_matched_user_id, f_service, f_identifier, f_profile) returning id into v_matched_authentication_id;
      insert into app_private.user_authentication_secrets (user_authentication_id, details) values
        (v_matched_authentication_id, f_auth_details);
      perform graphile_worker.add_job(
        'user__audit',
        json_build_object(
          'type', 'linked_account',
          'user_id', v_matched_user_id,
          'extra1', f_service,
          'extra2', f_identifier,
          'current_user_id', app_public.current_user_id()
        ));
    end if;
  end if;

  if v_matched_user_id is null then
    -- Create and return a new user account
    return app_private.register_user(f_service, f_identifier, f_profile, f_auth_details, v_email_verified);
  end if;

  update app_public.user_authentications
    set details = f_profile
    where id = v_matched_authentication_id;
  update app_private.user_authentication_secrets
    set details = f_auth_details
    where user_authentication_id = v_matched_authentication_id;
  update app_public.users
    set
      name = coalesce(users.name, v_name),
      avatar_url = coalesce(users.avatar_url, v_avatar_url)
    where id = v_matched_user_id
    returning * into v_user;
  return v_user;
end;
$$;


--
-- Name: FUNCTION link_or_register_user(f_user_id uuid, f_service character varying, f_identifier character varying, f_profile json, f_auth_details json); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.link_or_register_user(f_user_id uuid, f_service character varying, f_identifier character varying, f_profile json, f_auth_details json) IS 'If you''re logged in, this will link an additional OAuth login to your account if necessary. If you''re logged out it may find if an account already exists (based on OAuth details or email address) and return that, or create a new user account if necessary.';


--
-- Name: sessions; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.sessions (
    uuid uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    last_active timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: login(public.citext, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.login(username public.citext, password text) RETURNS app_private.sessions
    LANGUAGE plpgsql STRICT
    AS $$
declare
  v_user app_public.users;
  v_user_secret app_private.user_secrets;
  v_login_attempt_window_duration interval = interval '5 minutes';
  v_session app_private.sessions;
begin
  if username like '%@%' then
    -- It's an email
    select users.* into v_user
    from app_public.users
    inner join app_public.user_emails
    on (user_emails.user_id = users.id)
    where user_emails.email = login.username
    order by
      user_emails.is_verified desc, -- Prefer verified email
      user_emails.created_at asc -- Failing that, prefer the first registered (unverified users _should_ verify before logging in)
    limit 1;
  else
    -- It's a username
    select users.* into v_user
    from app_public.users
    where users.username = login.username;
  end if;

  if not (v_user is null) then
    -- Load their secrets
    select * into v_user_secret from app_private.user_secrets
    where user_secrets.user_id = v_user.id;

    -- Have there been too many login attempts?
    if (
      v_user_secret.first_failed_password_attempt is not null
    and
      v_user_secret.first_failed_password_attempt > NOW() - v_login_attempt_window_duration
    and
      v_user_secret.failed_password_attempts >= 3
    ) then
      raise exception 'User account locked - too many login attempts. Try again after 5 minutes.' using errcode = 'LOCKD';
    end if;

    -- Not too many login attempts, let's check the password.
    -- NOTE: `password_hash` could be null, this is fine since `NULL = NULL` is null, and null is falsy.
    if v_user_secret.password_hash = crypt(password, v_user_secret.password_hash) then
      if v_user_secret.password_reset_required then
        raise exception 'Please reset your password to continue signing in with it.' using errcode = 'PWRST';
      end if;
      -- Excellent - they're logged in! Let's reset the attempt tracking
      update app_private.user_secrets
      set failed_password_attempts = 0, first_failed_password_attempt = null, last_login_at = now()
      where user_id = v_user.id;
      -- Create a session for the user
      insert into app_private.sessions (user_id) values (v_user.id) returning * into v_session;
      -- And finally return the session
      return v_session;
    else
      -- Wrong password, bump all the attempt tracking figures
      update app_private.user_secrets
      set
        failed_password_attempts = (case when first_failed_password_attempt is null or first_failed_password_attempt < now() - v_login_attempt_window_duration then 1 else failed_password_attempts + 1 end),
        first_failed_password_attempt = (case when first_failed_password_attempt is null or first_failed_password_attempt < now() - v_login_attempt_window_duration then now() else first_failed_password_attempt end)
      where user_id = v_user.id;
      return null; -- Must not throw otherwise transaction will be aborted and attempts won't be recorded
    end if;
  else
    -- No user with that email/username was found
    return null;
  end if;
end;
$$;


--
-- Name: FUNCTION login(username public.citext, password text); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.login(username public.citext, password text) IS 'Returns a user that matches the username/password combo, or null on failure.';


--
-- Name: really_create_user(public.citext, text, boolean, text, text, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.really_create_user(username public.citext, email text, email_is_verified boolean, name text, avatar_url text, password text DEFAULT NULL::text) RETURNS app_public.users
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user app_public.users;
  v_username citext = username;
begin
  if password is not null then
    perform app_private.assert_valid_password(password);
  end if;
  if email is null then
    raise exception 'Email is required' using errcode = 'MODAT';
  end if;

  -- Insert the new user
  insert into app_public.users (username, name, avatar_url) values
    (v_username, name, avatar_url)
    returning * into v_user;

	-- Add the user's email
  insert into app_public.user_emails (user_id, email, is_verified, is_primary)
  values (v_user.id, email, email_is_verified, email_is_verified);

  -- Store the password
  if password is not null then
    update app_private.user_secrets
    set password_hash = crypt(password, gen_salt('bf'))
    where user_id = v_user.id;
  end if;

  -- Refresh the user
  select * into v_user from app_public.users where id = v_user.id;

  return v_user;
end;
$$;


--
-- Name: FUNCTION really_create_user(username public.citext, email text, email_is_verified boolean, name text, avatar_url text, password text); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.really_create_user(username public.citext, email text, email_is_verified boolean, name text, avatar_url text, password text) IS 'Creates a user account. All arguments are optional, it trusts the calling method to perform sanitisation.';


--
-- Name: recorded_media_ids(bytea); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.recorded_media_ids(data bytea) RETURNS SETOF uuid
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select distinct app_private.uuid_from_media_id(r.k[1])
  from regexp_matches(encode(data, 'escape'), 'media_[0-9a-z]{26}', 'g') as r(k)
  where position('media_'::bytea in data) > 0
$$;


--
-- Name: register_user(character varying, character varying, json, json, boolean); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.register_user(f_service character varying, f_identifier character varying, f_profile json, f_auth_details json, f_email_is_verified boolean DEFAULT false) RETURNS app_public.users
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user app_public.users;
  v_email citext;
  v_name text;
  v_username citext;
  v_avatar_url text;
  v_user_authentication_id uuid;
begin
  -- Extract data from the user's OAuth profile data.
  v_email := f_profile ->> 'email';
  v_name := f_profile ->> 'name';
  v_username := f_profile ->> 'username';
  v_avatar_url := f_profile ->> 'avatar_url';

  v_username = app_private.generate_unique_username(
    coalesce(v_username, v_name, 'user')
  );

  -- Create the user account
  v_user = app_private.really_create_user(
    username => v_username,
    email => v_email,
    email_is_verified => f_email_is_verified,
    name => v_name,
    avatar_url => v_avatar_url
  );

  -- Insert the user's private account data (e.g. OAuth tokens)
  insert into app_public.user_authentications (user_id, service, identifier, details) values
    (v_user.id, f_service, f_identifier, f_profile) returning id into v_user_authentication_id;
  insert into app_private.user_authentication_secrets (user_authentication_id, details) values
    (v_user_authentication_id, f_auth_details);

  return v_user;
end;
$$;


--
-- Name: FUNCTION register_user(f_service character varying, f_identifier character varying, f_profile json, f_auth_details json, f_email_is_verified boolean); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.register_user(f_service character varying, f_identifier character varying, f_profile json, f_auth_details json, f_email_is_verified boolean) IS 'Used to register a user from information gleaned from OAuth. Primarily used by link_or_register_user';


--
-- Name: renew_sponsorship(public.citext, interval, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.renew_sponsorship(org_slug public.citext, review_after interval DEFAULT '1 year'::interval, note text DEFAULT NULL::text) RETURNS app_private.organization_sponsorships
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_row app_private.organization_sponsorships;
begin
  update app_private.organization_sponsorships s
  set
    review_at = now() + review_after,
    note = case
      when renew_sponsorship.note is null then s.note
      when s.note is null then renew_sponsorship.note
      else s.note || E'\n' || renew_sponsorship.note
    end,
    updated_at = now()
  from app_public.organizations o
  where o.id = s.organization_id
    and o.slug = org_slug
    and s.ended_at is null
  returning s.* into v_row;

  if v_row.id is null then
    raise exception 'Organization "%" has no active sponsorship', org_slug using errcode = 'NTFND';
  end if;

  return v_row;
end;
$$;


--
-- Name: reset_password(uuid, text, text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.reset_password(user_id uuid, reset_token text, new_password text) RETURNS boolean
    LANGUAGE plpgsql STRICT
    AS $$
declare
  v_user app_public.users;
  v_user_secret app_private.user_secrets;
  v_token_max_duration interval = interval '3 days';
begin
  select users.* into v_user
  from app_public.users
  where id = user_id;

  if not (v_user is null) then
    -- Load their secrets
    select * into v_user_secret from app_private.user_secrets
    where user_secrets.user_id = v_user.id;

    -- Have there been too many reset attempts?
    if (
      v_user_secret.first_failed_reset_password_attempt is not null
    and
      v_user_secret.first_failed_reset_password_attempt > NOW() - v_token_max_duration
    and
      v_user_secret.failed_reset_password_attempts >= 20
    ) then
      raise exception 'Password reset locked - too many reset attempts' using errcode = 'LOCKD';
    end if;

    -- Not too many reset attempts, let's check the token
    if v_user_secret.reset_password_token = reset_token then
      -- Excellent - they're legit

      perform app_private.assert_valid_password(new_password);

      -- Let's reset the password as requested
      update app_private.user_secrets
      set
        password_hash = crypt(new_password, gen_salt('bf')),
        failed_password_attempts = 0,
        first_failed_password_attempt = null,
        reset_password_token = null,
        reset_password_token_generated = null,
        failed_reset_password_attempts = 0,
        first_failed_reset_password_attempt = null
      where user_secrets.user_id = v_user.id;

      -- Revoke the users' sessions
      delete from app_private.sessions
      where sessions.user_id = v_user.id;

      -- Notify user their password was reset
      perform graphile_worker.add_job(
        'user__audit',
        json_build_object(
          'type', 'reset_password',
          'user_id', v_user.id,
          'current_user_id', app_public.current_user_id()
        ));

      return true;
    else
      -- Wrong token, bump all the attempt tracking figures
      update app_private.user_secrets
      set
        failed_reset_password_attempts = (case when first_failed_reset_password_attempt is null or first_failed_reset_password_attempt < now() - v_token_max_duration then 1 else failed_reset_password_attempts + 1 end),
        first_failed_reset_password_attempt = (case when first_failed_reset_password_attempt is null or first_failed_reset_password_attempt < now() - v_token_max_duration then now() else first_failed_reset_password_attempt end)
      where user_secrets.user_id = v_user.id;
      return null;
    end if;
  else
    -- No user with that id was found
    return null;
  end if;
end;
$$;


--
-- Name: set_email_subscription(uuid, app_public.email_category, boolean); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.set_email_subscription(p_user_id uuid, p_category app_public.email_category, p_subscribed boolean) RETURNS void
    LANGUAGE sql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  insert into app_public.user_email_preferences (user_id, category, subscribed)
  values (p_user_id, p_category, p_subscribed)
  on conflict (user_id, category) do update
    set subscribed = excluded.subscribed;
$$;


--
-- Name: tg__add_audit_job(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__add_audit_job() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
declare
  v_user_id uuid;
  v_type text = TG_ARGV[0];
  v_user_id_attribute text = TG_ARGV[1];
  v_extra_attribute1 text = TG_ARGV[2];
  v_extra_attribute2 text = TG_ARGV[3];
  v_extra_attribute3 text = TG_ARGV[4];
  v_extra1 text;
  v_extra2 text;
  v_extra3 text;
begin
  if v_user_id_attribute is null then
    raise exception 'Invalid tg__add_audit_job call';
  end if;

  execute 'select ($1.' || quote_ident(v_user_id_attribute) || ')::uuid'
    using (case when TG_OP = 'INSERT' then NEW else OLD end)
    into v_user_id;

  if v_extra_attribute1 is not null then
    execute 'select ($1.' || quote_ident(v_extra_attribute1) || ')::text'
      using (case when TG_OP = 'DELETE' then OLD else NEW end)
      into v_extra1;
  end if;
  if v_extra_attribute2 is not null then
    execute 'select ($1.' || quote_ident(v_extra_attribute2) || ')::text'
      using (case when TG_OP = 'DELETE' then OLD else NEW end)
      into v_extra2;
  end if;
  if v_extra_attribute3 is not null then
    execute 'select ($1.' || quote_ident(v_extra_attribute3) || ')::text'
      using (case when TG_OP = 'DELETE' then OLD else NEW end)
      into v_extra3;
  end if;

  if v_user_id is not null then
    perform graphile_worker.add_job(
      'user__audit',
      json_build_object(
        'type', v_type,
        'user_id', v_user_id,
        'extra1', v_extra1,
        'extra2', v_extra2,
        'extra3', v_extra3,
        'current_user_id', app_public.current_user_id(),
        'schema', TG_TABLE_SCHEMA,
        'table', TG_TABLE_NAME
      ));
  end if;

  return NEW;
end;
$_$;


--
-- Name: FUNCTION tg__add_audit_job(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg__add_audit_job() IS 'For notifying a user that an auditable action has taken place. Call with audit event name, user ID attribute name, and optionally another value to be included (e.g. the PK of the table, or some other relevant information). e.g. `tg__add_audit_job(''added_email'', ''user_id'', ''email'')`';


--
-- Name: tg__add_job(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__add_job() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  perform graphile_worker.add_job(tg_argv[0], json_build_object('id', NEW.id));
  return NEW;
end;
$$;


--
-- Name: FUNCTION tg__add_job(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg__add_job() IS 'Useful shortcut to create a job on insert/update. Pass the task name as the first trigger argument, and optionally the queue name as the second argument. The record id will automatically be available on the JSON payload.';


--
-- Name: tg__bump_screen_heartbeat_on_project_set(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__bump_screen_heartbeat_on_project_set() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  insert into app_public.screen_heartbeats (screen_id, last_seen_by_admin_at)
  values (new.id, now())
  on conflict (screen_id) do update
    set last_seen_by_admin_at = excluded.last_seen_by_admin_at;
  return null;
end;
$$;


--
-- Name: tg__cloud_sync_hint(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__cloud_sync_hint() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_row jsonb;
  v_organization_id uuid;
begin
  if not exists (select 1 from app_public.cloud_connections)
    and not exists (select 1 from app_private.cloud_sync_presence) then
    return null;
  end if;

  v_row := to_jsonb(case when TG_OP = 'DELETE' then OLD else NEW end);
  if TG_ARGV[1] = 'project' then
    -- Gone already when the project's own delete cascaded here
    select organization_id into v_organization_id
    from app_public.projects
    where id = (v_row ->> TG_ARGV[0])::uuid;
  else
    v_organization_id := (v_row ->> TG_ARGV[0])::uuid;
  end if;

  if exists (
    select 1 from app_public.cloud_connections
    where organization_id = v_organization_id
  ) or exists (
    select 1 from app_private.cloud_sync_presence
    where organization_id = v_organization_id
      and seen_at > now() - interval '90 seconds'
  ) then
    perform pg_notify(
      'cloud_sync:' || v_organization_id,
      json_build_object(
        'entity', TG_TABLE_SCHEMA || '.' || TG_TABLE_NAME,
        'origin', nullif(current_setting('app.cloud_sync_origin', true), '')
      )::text
    );
  end if;
  return null;
end;
$$;


--
-- Name: tg__delete_temp_project_on_unassign(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__delete_temp_project_on_unassign() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  prev_project_id uuid;
begin
  if tg_op = 'UPDATE' then
    if old.current_project_id is not null
       and new.current_project_id is distinct from old.current_project_id then
      prev_project_id := old.current_project_id;
    end if;
  elsif tg_op = 'DELETE' then
    prev_project_id := old.current_project_id;
  end if;

  if prev_project_id is not null then
    delete from app_public.projects
    where id = prev_project_id
      and is_temporary = true;
  end if;

  return null;
end;
$$;


--
-- Name: tg__notify_org_screen_control_request(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__notify_org_screen_control_request() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_record record;
  v_org_id uuid;
begin
  if (TG_OP = 'DELETE') then
    v_record := OLD;
  else
    v_record := NEW;
  end if;
  select organization_id
    into v_org_id
    from app_public.screens
    where id = v_record.screen_id;
  if v_org_id is not null then
    perform pg_notify(
      'graphql:org_scr_reqs:' || v_org_id::text,
      json_build_object(
        'event', 'organizationPendingScreenControlRequestsUpdate',
        'subject', v_record.id,
        'id', v_record.id
      )::text
    );
  end if;
  return v_record;
end;
$$;


--
-- Name: tg__recording_id_in_commit_order(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__recording_id_in_commit_order() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  perform pg_advisory_xact_lock(hashtextextended(new.project_id::text, 0));
  new.id := nextval(pg_get_serial_sequence(tg_table_schema || '.' || tg_table_name, 'id'));
  return new;
end $$;


--
-- Name: tg__timestamps(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg__timestamps() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  NEW.created_at = (case when TG_OP = 'INSERT' then NOW() else OLD.created_at end);
  NEW.updated_at = (case when TG_OP = 'UPDATE' and OLD.updated_at >= NOW() then OLD.updated_at + interval '1 millisecond' else NOW() end);
  return NEW;
end;
$$;


--
-- Name: FUNCTION tg__timestamps(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg__timestamps() IS 'This trigger should be called on all tables with created_at, updated_at - it ensures that they cannot be manipulated and that updated_at will always be larger than the previous updated_at.';


--
-- Name: tg_capture_sources__sign_out_removed(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_capture_sources__sign_out_removed() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  delete from app_private.capture_source_secrets x where x.source_id = NEW.id;
  return NEW;
end;
$$;


--
-- Name: tg_capture_track_versions__tag_media(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_capture_track_versions__tag_media() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  new_tags text[];
begin
  select array['recording', s.kind] into new_tags
    from app_public.capture_tracks t
    join app_public.capture_sources s on s.id = t.source_id
    where t.id = NEW.track_id;
  update app_public.medias
    set tags = tags || array(
      select t from unnest(new_tags) t where t <> all(tags)
    )
    where id = NEW.media_id and not tags @> new_tags;
  return NEW;
end;
$$;


--
-- Name: tg_capture_tracks__delete_pieces(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_capture_tracks__delete_pieces() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  perform graphile_worker.add_job(
    'capture_tracks__delete_pieces', json_build_object('trackId', OLD.id)
  );
  return OLD;
end;
$$;


--
-- Name: tg_categories__default_sort_order(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_categories__default_sort_order() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if NEW.sort_order is null then
    select coalesce(max(sort_order) + 1, 0) into NEW.sort_order
      from app_public.categories
      where organization_id = NEW.organization_id;
  end if;
  return NEW;
end;
$$;


--
-- Name: tg_categories__forbid_template_from_other_org(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_categories__forbid_template_from_other_org() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: tg_categories__reset_auto_created_through(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_categories__reset_auto_created_through() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  NEW.auto_created_through = null;
  return NEW;
end;
$$;


--
-- Name: tg_categories__single_default(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_categories__single_default() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  update app_public.categories
    set is_default = false
    where organization_id = NEW.organization_id
      and id <> NEW.id
      and is_default;
  return null;
end;
$$;


--
-- Name: tg_client_plugin_versions__autoinstall_for_owner(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_client_plugin_versions__autoinstall_for_owner() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  insert into app_public.organization_client_plugins
    (organization_id, client_plugin_id, pinned_version_id, enabled)
  select p.owner_organization_id, p.id, null, true
    from app_public.client_plugins p
   where p.id = NEW.client_plugin_id
  on conflict (organization_id, client_plugin_id) do nothing;

  return NEW;
end;
$$;


--
-- Name: FUNCTION tg_client_plugin_versions__autoinstall_for_owner(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg_client_plugin_versions__autoinstall_for_owner() IS 'Installs a client plugin for its owning organization once a version builds';


--
-- Name: tg_media_dependencies__forbid_if_medias_within_different_org(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_media_dependencies__forbid_if_medias_within_different_org() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_parent_org_id uuid;
  v_child_org_id uuid;
begin
  select organization_id into v_parent_org_id from app_public.medias where id = NEW.parent_media_id;
  select organization_id into v_child_org_id from app_public.medias where id = NEW.child_media_id;

  if (v_parent_org_id <> v_child_org_id) then
    raise exception 'Cannot create this media dependency relation' using errcode='TGOCT';
  end if;
  return NEW;
end;
$$;


--
-- Name: tg_organization_looks__notify(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_organization_looks__notify() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: tg_organization_outputs__notify(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_organization_outputs__notify() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: tg_organizations__create_default_category(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_organizations__create_default_category() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if coalesce(current_setting('app.skip_default_categories', true), '') = 'on' then
    return NEW;
  end if;

  -- Others add their own; a generic default doesn't fit them
  if NEW.organization_type <> 'venue' then
    insert into app_public.categories(organization_id, name) values
      (NEW.id, 'Sunday Morning');
  end if;

  return NEW;
end;
$$;


--
-- Name: tg_organizations__time_zone(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_organizations__time_zone() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if not exists (select 1 from pg_timezone_names where name = new.time_zone) then
    raise exception 'Unknown time zone "%"', new.time_zone using errcode = 'INVLD';
  end if;
  return new;
end;
$$;


--
-- Name: tg_project_document_checkpoints__claim_media(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_project_document_checkpoints__claim_media() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  insert into app_private.recording_medias (project_id, media_id)
  select distinct p.id, m.id
  from inserted i
  join app_public.projects p on p.id = i.project_id
  cross join lateral app_private.recorded_media_ids(i.state) as f(media_id)
  join app_public.medias m
    on m.id = f.media_id and m.organization_id = p.organization_id
  on conflict do nothing;
  return null;
end;
$$;


--
-- Name: tg_project_document_updates__claim_media(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_project_document_updates__claim_media() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  insert into app_private.recording_medias (project_id, media_id)
  select distinct p.id, m.id
  from inserted i
  join app_public.projects p on p.id = i.project_id
  cross join lateral app_private.recorded_media_ids(i.update) as f(media_id)
  join app_public.medias m
    on m.id = f.media_id and m.organization_id = p.organization_id
  on conflict do nothing;
  return null;
end;
$$;


--
-- Name: tg_project_medias__cleanup_unused_media(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_project_medias__cleanup_unused_media() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if exists (
    select 1 from app_public.medias
    where id = OLD.media_id and is_user_uploaded is false
  ) and not exists (
    select 1 from app_public.project_medias where media_id = OLD.media_id
  ) then
    perform graphile_worker.add_job(
      'medias__delete',
      json_build_object('id', OLD.media_id, 'onlyIfUnlinked', true),
      run_at => now() + interval '1 hour',
      job_key => 'medias__delete_unlinked:' || OLD.media_id
    );
  end if;

  return OLD;
end;
$$;


--
-- Name: tg_project_tags__forbid_if_project_and_tag_within_different_org(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_project_tags__forbid_if_project_and_tag_within_different_org() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_tag_org_id uuid;
  v_project_org_id uuid;
begin
  select organization_id into v_tag_org_id from app_public.tags where id = NEW.tag_id;
  select
    organization_id into v_project_org_id
  from
    app_public.projects as p
  where
    p.id = NEW.project_id;

  if (v_tag_org_id <> v_project_org_id) then
    raise exception 'Cannot create this tag-project relation' using errcode='TGOCT';
  end if;
  return NEW;
end;
$$;


--
-- Name: tg_projects__forbid_if_category_is_not_same_org(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_projects__forbid_if_category_is_not_same_org() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
DECLARE
  v_category_org_id uuid;
begin
  select organization_id into v_category_org_id from app_public.categories where id = NEW.category_id;

  if (v_category_org_id <> NEW.organization_id) then
    raise exception 'Cannot assign this category to this project since they below to different organization' using errcode='CRORG';
  end if;
  return NEW;
end;
$$;


--
-- Name: tg_projects__keep_deleted(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_projects__keep_deleted() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: tg_recording_medias__release(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_recording_medias__release() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_is_user_uploaded boolean;
begin
  select is_user_uploaded into v_is_user_uploaded
  from app_public.medias
  where id = OLD.media_id and deleted_at is not null;

  if found and not exists (
    select 1 from app_private.recording_medias where media_id = OLD.media_id
  ) then
    perform graphile_worker.add_job(
      'medias__delete',
      json_build_object('id', OLD.media_id, 'onlyIfUnlinked', not v_is_user_uploaded),
      job_key => 'medias__delete_unclaimed:' || OLD.media_id
    );
  end if;

  return OLD;
end;
$$;


--
-- Name: tg_screens__enforce_limit(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_screens__enforce_limit() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_limit int := app_hidden.organization_screen_limit(new.organization_id);
begin
  if v_limit is null then
    return new;
  end if;

  -- Pulled from the cloud, which already allowed it
  if coalesce(current_setting('app.billing_enabled', true), '') <> 'on'
    and current_setting('app.cloud_sync', true) = 'on'
  then
    return new;
  end if;

  -- Serialize concurrent creates in the same org so the count holds
  perform pg_advisory_xact_lock(hashtext('screen_limit:' || new.organization_id::text));

  if (select count(*) from app_public.screens where organization_id = new.organization_id) >= v_limit then
    raise exception 'The Free plan includes up to % virtual screens. Upgrade to add more.', v_limit
      using errcode = 'LIMIT';
  end if;

  return new;
end;
$$;


--
-- Name: tg_screens__set_code(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_screens__set_code() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
begin
  if new.code is null
    or current_setting('app.cloud_sync', true) is distinct from 'on'
    or upper(new.code::text) !~ '^[2-9A-HJKMNP-Z]{4}$'
    or exists (
      select 1 from app_public.screens
      where code = new.code and id <> new.id
    )
  then
    new.code := coalesce(
      case when TG_OP = 'UPDATE' then old.code end,
      app_private.generate_screen_code()
    );
  else
    new.code := upper(new.code::text);
  end if;
  return new;
end;
$_$;


--
-- Name: tg_tasks__update_project_updated_at(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_tasks__update_project_updated_at() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  update app_public.projects
  set
    updated_at = now()
  where id = COALESCE(NEW.project_id, OLD.project_id);
  
  return null;
end;
$$;


--
-- Name: FUNCTION tg_tasks__update_project_updated_at(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg_tasks__update_project_updated_at() IS 'This trigger should be attached to all entity that is connected to a project. We use this to update the updated_at field in a project';


--
-- Name: tg_user_email_secrets__insert_with_user_email(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_user_email_secrets__insert_with_user_email() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_verification_token text;
begin
  if NEW.is_verified is false then
    v_verification_token = encode(gen_random_bytes(7), 'hex');
  end if;
  insert into app_private.user_email_secrets(user_email_id, verification_token) values(NEW.id, v_verification_token);
  return NEW;
end;
$$;


--
-- Name: FUNCTION tg_user_email_secrets__insert_with_user_email(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg_user_email_secrets__insert_with_user_email() IS 'Ensures that every user_email record has an associated user_email_secret record.';


--
-- Name: tg_user_secrets__clear_password_reset_required(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_user_secrets__clear_password_reset_required() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if new.password_hash is distinct from old.password_hash then
    new.password_reset_required = false;
  end if;
  return new;
end;
$$;


--
-- Name: tg_user_secrets__insert_with_user(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_user_secrets__insert_with_user() RETURNS trigger
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  insert into app_private.user_secrets(user_id) values(NEW.id);
  return NEW;
end;
$$;


--
-- Name: FUNCTION tg_user_secrets__insert_with_user(); Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON FUNCTION app_private.tg_user_secrets__insert_with_user() IS 'Ensures that every user record has an associated user_secret record.';


--
-- Name: tg_users__queue_welcome_email(); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.tg_users__queue_welcome_email() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  perform graphile_worker.add_job(
    'user__send_welcome_email',
    json_build_object('id', NEW.id),
    run_at := now() + interval '30 minutes',
    job_key := 'user__send_welcome_email:' || NEW.id
  );
  return NEW;
end;
$$;


--
-- Name: user_wants_email(uuid, app_public.email_category); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.user_wants_email(p_user_id uuid, p_category app_public.email_category) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select coalesce(
    (select subscribed from app_public.user_email_preferences
      where user_id = p_user_id and category = p_category),
    true
  );
$$;


--
-- Name: uuid_from_media_id(text); Type: FUNCTION; Schema: app_private; Owner: -
--

CREATE FUNCTION app_private.uuid_from_media_id(media_id text) RETURNS uuid
    LANGUAGE sql IMMUTABLE STRICT PARALLEL SAFE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $_$
  with bits as (
    select string_agg(
      (strpos('0123456789abcdefghjkmnpqrstvwxyz', c) - 1)::bit(5)::text, ''
      order by i
    ) as b
    from unnest(string_to_array(substring(media_id from 7), null))
      with ordinality as x(c, i)
  )
  select (
    select string_agg(
      to_hex(substring(b from 3 + 4 * n for 4)::bit(4)::int), '' order by n
    )
    from generate_series(0, 31) as n
  )::uuid
  from bits
  where media_id ~ '^media_[0-7][0-9a-hjkmnp-tv-z]{25}$'
$_$;


--
-- Name: accept_invitation_to_organization(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.accept_invitation_to_organization(invitation_id uuid, code text DEFAULT NULL::text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_organization app_public.organizations;
  v_email citext;
begin
  v_organization = app_public.organization_for_invitation(invitation_id, code);

  select email into v_email from app_public.organization_invitations where id = invitation_id;

  -- Accept the user into the organization
  insert into app_public.organization_memberships (organization_id, user_id)
    values(v_organization.id, app_public.current_user_id())
    on conflict do nothing;

  perform app_private.ensure_practice_organization(app_public.current_user_id());

  if v_email is not null then
    update app_public.user_emails
    set
      is_verified = true,
      is_primary = is_primary or not exists(
        select 1 from app_public.user_emails other_email where other_email.user_id = user_emails.user_id and other_email.is_primary is true
      )
    where user_id = app_public.current_user_id()
    and email = v_email
    and is_verified is false
    and not exists(
      select 1 from app_public.user_emails other_email where other_email.email = v_email and other_email.is_verified is true
    );
  end if;

  -- Delete the invitation
  delete from app_public.organization_invitations where id = invitation_id;
end;
$$;


--
-- Name: accept_join_request_to_organization(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.accept_join_request_to_organization(request_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_request app_public.organization_join_requests;
begin
  select * into v_request from app_public.organization_join_requests where id = request_id;

  if not exists(
    select 1 from app_public.organization_memberships
      where organization_memberships.organization_id = v_request.organization_id
      and organization_memberships.user_id = app_public.current_user_id()
      and is_owner is true
  ) then
    raise exception 'You''re not the owner of this organization' using errcode = 'DNIED';
  end if;

  -- Accept the user into the organization
  insert into app_public.organization_memberships (organization_id, user_id)
    values(v_request.organization_id, v_request.user_id)
    on conflict do nothing;

  perform app_private.ensure_practice_organization(v_request.user_id);

  -- Delete the join request
  delete from app_public.organization_join_requests where id = request_id;

  perform graphile_worker.add_job(
    'organization_join_requests__send_request_accepted',
    json_build_object('organization_id', v_request.organization_id, 'user_id', v_request.user_id)
  );
end;
$$;


--
-- Name: apply_for_sponsorship(uuid, integer, text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.apply_for_sponsorship(organization_id uuid, weekly_attendance integer, about_church text, intended_use text DEFAULT NULL::text) RETURNS boolean
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user app_public.users;
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to apply' using errcode = 'LOGIN';
  end if;

  select * into v_user from app_public.users where id = app_public.current_user_id();
  if not v_user.is_verified then
    raise exception 'Please verify your email address before applying' using errcode = 'VRFY2';
  end if;

  if not exists (
    select 1 from app_public.organization_memberships m
    where m.organization_id = apply_for_sponsorship.organization_id
      and m.user_id = v_user.id
      and (m.is_owner or m.is_billing_contact)
  ) then
    raise exception 'Only the organization owner or billing contact can apply' using errcode = 'DNIED';
  end if;

  if exists (
    select 1 from app_private.organization_sponsorships s
    where s.organization_id = apply_for_sponsorship.organization_id
      and s.ended_at is null
  ) then
    raise exception 'This organization is already sponsored' using errcode = 'DUPOF';
  end if;

  if exists (
    select 1 from app_private.sponsorship_applications a
    where a.organization_id = apply_for_sponsorship.organization_id
      and a.status = 'pending'
  ) then
    raise exception 'You already have an application waiting for review' using errcode = 'DUPOF';
  end if;

  if about_church is null or length(trim(about_church)) = 0 then
    raise exception 'Please tell us a little about your church' using errcode = 'CHECK';
  end if;

  insert into app_private.sponsorship_applications
    (organization_id, user_id, weekly_attendance, about_church, intended_use)
  values (
    apply_for_sponsorship.organization_id,
    v_user.id,
    apply_for_sponsorship.weekly_attendance,
    trim(apply_for_sponsorship.about_church),
    nullif(trim(apply_for_sponsorship.intended_use), '')
  );

  return true;
end;
$$;


--
-- Name: FUNCTION apply_for_sponsorship(organization_id uuid, weekly_attendance integer, about_church text, intended_use text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.apply_for_sponsorship(organization_id uuid, weekly_attendance integer, about_church text, intended_use text) IS 'Apply for the small-church sponsorship (a free Cloud plan). Only the organization owner or billing contact can apply.';


--
-- Name: capture_sources; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.capture_sources (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    project_id uuid NOT NULL,
    device_key text NOT NULL,
    label text NOT NULL,
    is_enabled boolean DEFAULT true NOT NULL,
    removed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    kind text DEFAULT 'camera'::text NOT NULL,
    CONSTRAINT capture_sources_device_key_check CHECK (((length(device_key) >= 8) AND (length(device_key) <= 64))),
    CONSTRAINT capture_sources_kind_check CHECK ((kind = ANY (ARRAY['camera'::text, 'audio'::text]))),
    CONSTRAINT capture_sources_label_check CHECK (((length(label) >= 1) AND (length(label) <= 100)))
);


--
-- Name: TABLE capture_sources; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.capture_sources IS '@cloudSync
@cloudSyncConflict cloudWins
@omit create,update,delete
A device turned on as a camera for a project.';


--
-- Name: COLUMN capture_sources.device_key; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_sources.device_key IS '@omit
Which browser and webcam it is.';


--
-- Name: COLUMN capture_sources.is_enabled; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_sources.is_enabled IS 'Whether it records when the project does. Turned on and off from the device or the project.';


--
-- Name: COLUMN capture_sources.removed_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_sources.removed_at IS 'Removed from the project''s cameras; its device is signed out. Its videos are kept.';


--
-- Name: COLUMN capture_sources.kind; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_sources.kind IS '`camera`, or `audio` for an audio interface with a track per channel.';


--
-- Name: capture_sources_last_seen_at(app_public.capture_sources); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.capture_sources_last_seen_at(source app_public.capture_sources) RETURNS timestamp with time zone
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select s.last_seen_at from app_private.capture_source_secrets s
   where s.source_id = source.id;
$$;


--
-- Name: FUNCTION capture_sources_last_seen_at(source app_public.capture_sources); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.capture_sources_last_seen_at(source app_public.capture_sources) IS 'When the camera last checked in with this server. Null if it never has.';


--
-- Name: capture_tracks; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.capture_tracks (
    id uuid NOT NULL,
    organization_id uuid NOT NULL,
    project_id uuid NOT NULL,
    take_id uuid NOT NULL,
    source_id uuid NOT NULL,
    mime_type text NOT NULL,
    started_at timestamp with time zone NOT NULL,
    clock_offset_ms integer DEFAULT 0 NOT NULL,
    ended_at timestamp with time zone,
    ended_reason text,
    piece_count integer,
    duration_ms bigint,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    group_id uuid,
    channels integer[],
    label text,
    sample_rate integer,
    frame_count bigint,
    dropouts jsonb,
    CONSTRAINT capture_tracks_duration_ms_check CHECK ((duration_ms >= 0)),
    CONSTRAINT capture_tracks_ended_reason_check CHECK ((ended_reason = ANY (ARRAY['stopped'::text, 'interrupted'::text, 'track_ended'::text, 'max_duration'::text, 'storage_full'::text]))),
    CONSTRAINT capture_tracks_frame_count_check CHECK ((frame_count >= 0)),
    CONSTRAINT capture_tracks_label_check CHECK ((length(label) <= 100)),
    CONSTRAINT capture_tracks_mime_type_check CHECK ((length(mime_type) <= 200)),
    CONSTRAINT capture_tracks_piece_count_check CHECK ((piece_count >= 0)),
    CONSTRAINT capture_tracks_sample_rate_check CHECK ((sample_rate > 0))
);


--
-- Name: TABLE capture_tracks; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.capture_tracks IS '@cloudSync
@cloudSyncConflict cloudWins
@omit create,update,delete
One camera''s video in a recording, or one part of it after the camera restarted.';


--
-- Name: COLUMN capture_tracks.group_id; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_tracks.group_id IS 'Audio tracks with the same one start at the same sample.';


--
-- Name: COLUMN capture_tracks.channels; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_tracks.channels IS 'The device''s channels in this track, from 1. Two are a stereo pair.';


--
-- Name: COLUMN capture_tracks.frame_count; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_tracks.frame_count IS 'Samples per channel. Against the start and end times, shows how fast the device''s clock runs.';


--
-- Name: COLUMN capture_tracks.dropouts; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_tracks.dropouts IS 'Where lost audio was replaced by silence: a list of `atFrame`, `frames` and `cause`.';


--
-- Name: capture_sources_latest_track(app_public.capture_sources); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.capture_sources_latest_track(source app_public.capture_sources) RETURNS app_public.capture_tracks
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select * from app_public.capture_tracks t
   where t.source_id = source.id
   order by t.started_at desc, t.id desc
   limit 1;
$$;


--
-- Name: FUNCTION capture_sources_latest_track(source app_public.capture_sources); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.capture_sources_latest_track(source app_public.capture_sources) IS 'What the camera recorded last, to show how its upload is going.';


--
-- Name: capture_tracks_bytes_to_upload(app_public.capture_tracks); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.capture_tracks_bytes_to_upload(track app_public.capture_tracks) RETURNS bigint
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select greatest(u.bytes_recorded - u.bytes_received, 0)
    from app_private.capture_track_uploads u
   where u.track_id = track.id;
$$;


--
-- Name: FUNCTION capture_tracks_bytes_to_upload(track app_public.capture_tracks); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.capture_tracks_bytes_to_upload(track app_public.capture_tracks) IS 'How much the camera has recorded that hasn''t reached this server yet.';


--
-- Name: capture_tracks_upload_status(app_public.capture_tracks); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.capture_tracks_upload_status(track app_public.capture_tracks) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select case
    when u.track_id is null then null
    -- Closed after going quiet: what's saved is final
    when u.pieces_deleted_at is not null then 'done'
    when track.piece_count is null then 'recording'
    when track.piece_count = 0 then 'done'
    when u.contiguous_pieces < track.piece_count then 'uploading'
    when u.join_status = 'failed' then 'failed'
    -- Still done if someone deleted the video afterwards
    when u.join_status = 'done' then 'done'
    when exists (
      select 1 from app_public.capture_track_versions v
       where v.track_id = track.id and v.is_complete
    ) then 'done'
    else 'processing'
  end
  from (select track.id) t
  left join app_private.capture_track_uploads u on u.track_id = track.id;
$$;


--
-- Name: FUNCTION capture_tracks_upload_status(track app_public.capture_tracks); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.capture_tracks_upload_status(track app_public.capture_tracks) IS '`recording`, `uploading`, `processing`, `done` or `failed`. Null on a server the camera doesn''t upload to.';


--
-- Name: change_password(text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.change_password(old_password text, new_password text) RETURNS boolean
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user app_public.users;
  v_user_secret app_private.user_secrets;
begin
  select users.* into v_user
  from app_public.users
  where id = app_public.current_user_id();

  if not (v_user is null) then
    -- Load their secrets
    select * into v_user_secret from app_private.user_secrets
    where user_secrets.user_id = v_user.id;

    if v_user_secret.password_hash = crypt(old_password, v_user_secret.password_hash) then
      perform app_private.assert_valid_password(new_password);

      -- Reset the password as requested
      update app_private.user_secrets
      set
        password_hash = crypt(new_password, gen_salt('bf'))
      where user_secrets.user_id = v_user.id;

      -- Revoke all other sessions
      delete from app_private.sessions
      where sessions.user_id = v_user.id
      and sessions.uuid <> app_public.current_session_id();

      -- Notify user their password was changed
      perform graphile_worker.add_job(
        'user__audit',
        json_build_object(
          'type', 'change_password',
          'user_id', v_user.id,
          'current_user_id', app_public.current_user_id()
        ));

      return true;
    else
      raise exception 'Incorrect password' using errcode = 'CREDS';
    end if;
  else
    raise exception 'You must log in to change your password' using errcode = 'LOGIN';
  end if;
end;
$$;


--
-- Name: FUNCTION change_password(old_password text, new_password text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.change_password(old_password text, new_password text) IS 'Enter your old password and a new password to change your password.';


--
-- Name: confirm_account_deletion(text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.confirm_account_deletion(token text) RETURNS boolean
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user_secret app_private.user_secrets;
  v_token_max_duration interval = interval '3 days';
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to delete your account' using errcode = 'LOGIN';
  end if;

  select * into v_user_secret
    from app_private.user_secrets
    where user_secrets.user_id = app_public.current_user_id();

  if v_user_secret is null then
    -- Success: they're already deleted
    return true;
  end if;

  -- Check the token
  if (
    -- token is still valid
    v_user_secret.delete_account_token_generated > now() - v_token_max_duration
  and
    -- token matches
    v_user_secret.delete_account_token = token
  ) then
    -- Token passes; delete their account :(
    delete from app_public.users where id = app_public.current_user_id();
    return true;
  end if;

  raise exception 'The supplied token was incorrect - perhaps you''re logged in to the wrong account, or the token has expired?' using errcode = 'DNIED';
end;
$$;


--
-- Name: FUNCTION confirm_account_deletion(token text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.confirm_account_deletion(token text) IS 'If you''re certain you want to delete your account, use `requestAccountDeletion` to request an account deletion token, and then supply the token through this mutation to complete account deletion.';


--
-- Name: create_capture_invite(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.create_capture_invite(project_id uuid) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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


--
-- Name: FUNCTION create_capture_invite(project_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.create_capture_invite(project_id uuid) IS 'A code that turns devices into cameras for the project. It works for a day.';


--
-- Name: create_full_project(uuid, text, text, uuid[], uuid, timestamp with time zone, uuid, time without time zone); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.create_full_project(p_organization_id uuid, name text, slug text, tags uuid[], category_id uuid DEFAULT NULL::uuid, target_date timestamp with time zone DEFAULT NULL::timestamp with time zone, template_project_id uuid DEFAULT NULL::uuid, target_time time without time zone DEFAULT NULL::time without time zone) RETURNS app_public.projects
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_project app_public.projects;
  tag_id uuid;
begin
  insert into app_public.projects (organization_id, name, slug, category_id, target_date, target_time, creator_user_id) values (p_organization_id, name, slug, category_id, target_date, target_time, app_public.current_user_id()) returning * into v_project;
  foreach tag_id in array tags loop
    insert into app_public.project_tags (project_id, tag_id) values (v_project.id, tag_id);
  end loop;

  if template_project_id is not null then
    perform app_hidden.copy_project_content(template_project_id, v_project.id);
    select * into v_project from app_public.projects where id = v_project.id;
  end if;

  return v_project;
end;
$$;


--
-- Name: create_organization(public.citext, text, app_public.organization_type, boolean, boolean, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.create_organization(slug public.citext, name text, organization_type app_public.organization_type DEFAULT 'venue'::app_public.organization_type, is_public boolean DEFAULT false, with_default_categories boolean DEFAULT true, time_zone text DEFAULT NULL::text) RETURNS app_public.organizations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: screen_guests; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.screen_guests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    display_name text NOT NULL,
    email text,
    passcode_hash text NOT NULL,
    is_active boolean DEFAULT true NOT NULL,
    expires_at timestamp with time zone,
    created_by uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE screen_guests; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.screen_guests IS 'Registered guest identities scoped to an organization.';


--
-- Name: COLUMN screen_guests.passcode_hash; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screen_guests.passcode_hash IS '@omit';


--
-- Name: create_screen_guest(uuid, text, text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.create_screen_guest(organization_id uuid, display_name text, passcode text, email text DEFAULT NULL::text) RETURNS app_public.screen_guests
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
#variable_conflict use_variable
declare
  result app_public.screen_guests;
  v_user_id uuid := app_public.current_user_id();
begin
  if v_user_id is null
     or organization_id not in (select app_public.current_user_member_organization_ids())
  then
    raise exception 'You must be a member of the organization to manage guest access' using errcode = 'NACES';
  end if;

  if length(coalesce(passcode, '')) < 4 then
    raise exception 'Passcode must be at least 4 characters' using errcode = 'BADPC';
  end if;

  insert into app_public.screen_guests
    (organization_id, display_name, email, passcode_hash, created_by)
  values
    (organization_id, display_name, nullif(email, ''), crypt(passcode, gen_salt('bf')), v_user_id)
  returning * into result;

  return result;
end;
$$;


--
-- Name: create_temporary_project(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.create_temporary_project(screen_id uuid) RETURNS app_public.projects
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_screen app_public.screens;
  v_project app_public.projects;
  v_slug text;
begin
  if not app_private.current_session_can_control_screen(screen_id) then
    raise exception 'You do not have control of this screen' using errcode = 'NACES';
  end if;

  select * into v_screen from app_public.screens where id = screen_id;
  if v_screen.id is null then
    raise exception 'Screen not found' using errcode = 'NTFND';
  end if;

  v_slug := 'temp-' || replace(gen_random_uuid()::text, '-', '');

  insert into app_public.projects (
    organization_id,
    creator_user_id,
    name,
    slug,
    is_temporary
  ) values (
    v_screen.organization_id,
    app_public.current_user_id(),
    'Temporary project',
    v_slug,
    true
  ) returning * into v_project;

  update app_public.screens
  set current_project_id = v_project.id
  where id = screen_id;

  return v_project;
end;
$$;


--
-- Name: current_capture_takes(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_capture_takes() RETURNS SETOF app_public.capture_takes
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select t.* from app_public.capture_takes t
    join app_public.organizations o on o.id = t.organization_id
   where o.experimental_features_enabled
     and t.organization_id in (select app_public.current_user_member_organization_ids())
     and t.started_at <= now() and t.stopped_at is null and t.cancelled_at is null
     and (t.stops_at is null or t.stops_at > now())
   order by t.started_at, t.id;
$$;


--
-- Name: FUNCTION current_capture_takes(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.current_capture_takes() IS 'Recordings going on now in the user''s organizations, for devices that record whatever starts.';


--
-- Name: current_screen_guest_session(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_screen_guest_session() RETURNS app_public.screen_guest_sessions
    LANGUAGE sql STABLE
    AS $$
  select s.* from app_public.screen_guest_sessions s
  where s.id = app_public.current_screen_guest_session_id();
$$;


--
-- Name: current_screen_guest_session_id(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_screen_guest_session_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  select nullif(current_setting('jwt.claims.screen_guest_session_id', true), '')::uuid;
$$;


--
-- Name: current_session_id(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_session_id() RETURNS uuid
    LANGUAGE sql STABLE
    AS $$
  select nullif(pg_catalog.current_setting('jwt.claims.session_id', true), '')::uuid;
$$;


--
-- Name: FUNCTION current_session_id(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.current_session_id() IS 'Handy method to get the current session ID.';


--
-- Name: current_user(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public."current_user"() RETURNS app_public.users
    LANGUAGE sql STABLE
    AS $$
  select users.* from app_public.users where id = app_public.current_user_id();
$$;


--
-- Name: FUNCTION "current_user"(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public."current_user"() IS 'The currently logged in user (or null if not logged in).';


--
-- Name: current_user_can_access_category(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_can_access_category(category_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists(select 1 from app_public.categories where id = category_id and organization_id in (select app_public.current_user_member_organization_ids()));
$$;


--
-- Name: current_user_can_access_cloud_connection(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_can_access_cloud_connection(cloud_connection_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists(select 1 from app_public.cloud_connections where id = cloud_connection_id and organization_id in (select app_public.current_user_member_organization_ids()));
$$;


--
-- Name: current_user_can_access_media(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_can_access_media(media_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists(select 1 from app_public.medias where id = media_id and organization_id in (select app_public.current_user_member_organization_ids()));
$$;


--
-- Name: current_user_can_access_project(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_can_access_project(project_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists(select 1 from app_public.projects where id = project_id and deleted_at is null and organization_id in (select app_public.current_user_member_organization_ids()));
$$;


--
-- Name: current_user_can_access_screen(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_can_access_screen(screen_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists(
    select 1
    from app_public.screens
    where id = screen_id
      and organization_id in (select app_public.current_user_member_organization_ids())
  );
$$;


--
-- Name: current_user_can_access_tag(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_can_access_tag(tag_id uuid) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists(select 1 from app_public.tags where id = tag_id and organization_id in (select app_public.current_user_member_organization_ids()));
$$;


--
-- Name: current_user_id(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_id() RETURNS uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select user_id from app_private.sessions where uuid = app_public.current_session_id();
$$;


--
-- Name: FUNCTION current_user_id(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.current_user_id() IS 'Handy method to get the current user ID for use in RLS policies, etc; in GraphQL, use `currentUser{id}` instead.';


--
-- Name: current_user_invited_organization_ids(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_invited_organization_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select organization_id from app_public.organization_invitations
    where user_id = app_public.current_user_id();
$$;


--
-- Name: current_user_member_organization_ids(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.current_user_member_organization_ids() RETURNS SETOF uuid
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select organization_id from app_public.organization_memberships
    where user_id = app_public.current_user_id();
$$;


--
-- Name: delete_organization(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.delete_organization(organization_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if exists(
    select 1
    from app_public.organization_memberships
    where user_id = app_public.current_user_id()
    and organization_memberships.organization_id = delete_organization.organization_id
    and is_owner is true
  ) then
    delete from app_public.organizations where id = organization_id;
  end if;
end;
$$;


--
-- Name: delete_organization_look(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.delete_organization_look(organization_id uuid, key text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
#variable_conflict use_column
begin
  if not (delete_organization_look.organization_id in (select app_public.current_user_member_organization_ids())) then
    raise exception 'Only members can delete looks' using errcode = 'DNIED';
  end if;

  insert into app_public.organization_looks (organization_id, key, look, deleted_at)
  values (delete_organization_look.organization_id, delete_organization_look.key, '{}', now())
  on conflict (organization_id, key) do update set deleted_at = now();
end;
$$;


--
-- Name: FUNCTION delete_organization_look(organization_id uuid, key text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.delete_organization_look(organization_id uuid, key text) IS 'Deletes a look from every project in the organization.';


--
-- Name: delete_organization_output(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.delete_organization_output(organization_id uuid, key text) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION delete_organization_output(organization_id uuid, key text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.delete_organization_output(organization_id uuid, key text) IS 'Deletes an output from every project in the organization. Main can''t be deleted.';


--
-- Name: delete_project(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.delete_project(project_id uuid) RETURNS void
    LANGUAGE plpgsql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION delete_project(project_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.delete_project(project_id uuid) IS 'Deletes a project. It''s kept hidden, with its recordings.';


--
-- Name: delete_screen_guest(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.delete_screen_guest(id uuid) RETURNS uuid
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
#variable_conflict use_variable
declare
  v_user_id uuid := app_public.current_user_id();
  v_entry app_public.screen_guests;
begin
  select sg.* into v_entry
  from app_public.screen_guests sg
  where sg.id = id;
  if v_entry is null then
    return id;
  end if;
  if v_user_id is null
     or v_entry.organization_id not in (select app_public.current_user_member_organization_ids())
  then
    raise exception 'You must be a member of the organization to manage guest access' using errcode = 'NACES';
  end if;

  delete from app_public.screen_guests sg where sg.id = id;
  return id;
end;
$$;


--
-- Name: duplicate_project(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.duplicate_project(project_id uuid, name text DEFAULT NULL::text) RETURNS app_public.projects
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION duplicate_project(project_id uuid, name text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.duplicate_project(project_id uuid, name text) IS 'Creates a copy of a project, including its document, tags and media links.';


--
-- Name: ensure_practice_organization(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.ensure_practice_organization() RETURNS app_public.organizations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to create an organization' using errcode = 'LOGIN';
  end if;
  return app_private.ensure_practice_organization(app_public.current_user_id());
end;
$$;


--
-- Name: FUNCTION ensure_practice_organization(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.ensure_practice_organization() IS 'Returns the current user''s practice space, making it first if they have none.';


--
-- Name: forgot_password(public.citext); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.forgot_password(email public.citext) RETURNS void
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user_email app_public.user_emails;
  v_token text;
  v_token_min_duration_between_emails interval = interval '3 minutes';
  v_token_max_duration interval = interval '3 days';
  v_now timestamptz = clock_timestamp(); -- Function can be called multiple during transaction
  v_latest_attempt timestamptz;
begin
  -- Find the matching user_email:
  select user_emails.* into v_user_email
  from app_public.user_emails
  where user_emails.email = forgot_password.email
  order by is_verified desc, id desc;

  -- If there is no match:
  if v_user_email is null then
    -- This email doesn't exist in the system; trigger an email stating as much.

    -- We do not allow this email to be triggered more than once every 15
    -- minutes, so we need to track it:
    insert into app_private.unregistered_email_password_resets (email, latest_attempt)
      values (forgot_password.email, v_now)
      on conflict on constraint unregistered_email_pkey
      do update
        set latest_attempt = v_now, attempts = unregistered_email_password_resets.attempts + 1
        where unregistered_email_password_resets.latest_attempt < v_now - interval '15 minutes'
      returning latest_attempt into v_latest_attempt;

    if v_latest_attempt = v_now then
      perform graphile_worker.add_job(
        'user__forgot_password_unregistered_email',
        json_build_object('email', forgot_password.email::text)
      );
    end if;

    -- TODO: we should clear out the unregistered_email_password_resets table periodically.

    return;
  end if;

  -- There was a match.
  -- See if we've triggered a reset recently:
  if exists(
    select 1
    from app_private.user_email_secrets
    where user_email_id = v_user_email.id
    and password_reset_email_sent_at is not null
    and password_reset_email_sent_at > v_now - v_token_min_duration_between_emails
  ) then
    -- If so, take no action.
    return;
  end if;

  -- Fetch or generate reset token:
  update app_private.user_secrets
  set
    reset_password_token = (
      case
      when reset_password_token is null or reset_password_token_generated < v_now - v_token_max_duration
      then encode(gen_random_bytes(7), 'hex')
      else reset_password_token
      end
    ),
    reset_password_token_generated = (
      case
      when reset_password_token is null or reset_password_token_generated < v_now - v_token_max_duration
      then v_now
      else reset_password_token_generated
      end
    )
  where user_id = v_user_email.user_id
  returning reset_password_token into v_token;

  -- Don't allow spamming an email:
  update app_private.user_email_secrets
  set password_reset_email_sent_at = v_now
  where user_email_id = v_user_email.id;

  -- Trigger email send:
  perform graphile_worker.add_job(
    'user__forgot_password',
    json_build_object('id', v_user_email.user_id, 'email', v_user_email.email::text, 'token', v_token)
  );

end;
$$;


--
-- Name: FUNCTION forgot_password(email public.citext); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.forgot_password(email public.citext) IS 'If you''ve forgotten your password, give us one of your email addresses and we''ll send you a reset token. Note this only works if you have added an email address!';


--
-- Name: invitation_preview(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.invitation_preview(invitation_id uuid, code text DEFAULT NULL::text) RETURNS app_public.invitation_preview
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_invitation app_public.organization_invitations;
  v_result app_public.invitation_preview;
begin
  select * into v_invitation from app_public.organization_invitations where id = invitation_id;

  if v_invitation is null then
    return null;
  end if;

  if v_invitation.user_id is null and v_invitation.code is distinct from invitation_preview.code then
    return null;
  end if;

  select name into v_result.organization_name
    from app_public.organizations where id = v_invitation.organization_id;

  if v_invitation.user_id is not null then
    v_result.has_account = true;
  else
    v_result.email = v_invitation.email;
    v_result.has_account = exists(
      select 1 from app_public.user_emails where user_emails.email = v_invitation.email
    );
  end if;

  return v_result;
end;
$$;


--
-- Name: FUNCTION invitation_preview(invitation_id uuid, code text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.invitation_preview(invitation_id uuid, code text) IS 'Public summary of an invitation so the invitee can be guided to sign in or sign up. Returns null when the invitation or code does not match.';


--
-- Name: invite_to_organization(uuid, public.citext, public.citext); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.invite_to_organization(organization_id uuid, username public.citext DEFAULT NULL::public.citext, email public.citext DEFAULT NULL::public.citext) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_code text;
  v_user app_public.users;
begin
  -- Are we allowed to add this person
  -- Are we logged in
  if app_public.current_user_id() is null then
    raise exception 'You must log in to invite a user' using errcode = 'LOGIN';
  end if;

  select * into v_user from app_public.users where users.username = invite_to_organization.username;

  -- Are we the owner of this organization
  if not exists(
    select 1 from app_public.organization_memberships
      where organization_memberships.organization_id = invite_to_organization.organization_id
      and organization_memberships.user_id = app_public.current_user_id()
      and is_owner is true
  ) then
    raise exception 'You''re not the owner of this organization' using errcode = 'DNIED';
  end if;

  if v_user.id is not null and exists(
    select 1 from app_public.organization_memberships
      where organization_memberships.organization_id = invite_to_organization.organization_id
      and organization_memberships.user_id = v_user.id
  ) then
    raise exception 'Cannot invite someone who is already a member' using errcode = 'ISMBR';
  end if;

  if email is not null then
    v_code = encode(gen_random_bytes(7), 'hex');
  end if;

  if v_user.id is not null and not v_user.is_verified then
    raise exception 'The user you attempted to invite has not verified their account' using errcode = 'VRFY2';
  end if;

  if v_user.id is null and email is null then
    raise exception 'Could not find person to invite' using errcode = 'NTFND';
  end if;

  -- Invite the user
  insert into app_public.organization_invitations(organization_id, user_id, email, code)
    values (invite_to_organization.organization_id, v_user.id, email, v_code);
end;
$$;


--
-- Name: logout(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.logout() RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  -- Delete the session
  delete from app_private.sessions where uuid = app_public.current_session_id();
  -- Clear the identifier from the transaction
  perform set_config('jwt.claims.session_id', '', true);
end;
$$;


--
-- Name: user_emails; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.user_emails (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid DEFAULT app_public.current_user_id() NOT NULL,
    email public.citext NOT NULL,
    is_verified boolean DEFAULT false NOT NULL,
    is_primary boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_emails_email_check CHECK ((email OPERATOR(public.~) '[^@]+@[^@]+\.[^@]+'::public.citext)),
    CONSTRAINT user_emails_must_be_verified_to_be_primary CHECK (((is_primary IS FALSE) OR (is_verified IS TRUE)))
);


--
-- Name: TABLE user_emails; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.user_emails IS 'Information about a user''s email address.';


--
-- Name: COLUMN user_emails.email; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.user_emails.email IS 'The users email address, in `a@b.c` format.';


--
-- Name: COLUMN user_emails.is_verified; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.user_emails.is_verified IS 'True if the user has is_verified their email address (by clicking the link in the email we sent them, or logging in with a social login provider), false otherwise.';


--
-- Name: make_email_primary(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.make_email_primary(email_id uuid) RETURNS app_public.user_emails
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user_email app_public.user_emails;
begin
  select * into v_user_email from app_public.user_emails where id = email_id and user_id = app_public.current_user_id();
  if v_user_email is null then
    raise exception 'That''s not your email' using errcode = 'DNIED';
    return null;
  end if;
  if v_user_email.is_verified is false then
    raise exception 'You may not make an unverified email primary' using errcode = 'VRFY1';
  end if;
  update app_public.user_emails set is_primary = false where user_id = app_public.current_user_id() and is_primary is true and id <> email_id;
  update app_public.user_emails set is_primary = true where user_id = app_public.current_user_id() and is_primary is not true and id = email_id returning * into v_user_email;
  return v_user_email;
end;
$$;


--
-- Name: FUNCTION make_email_primary(email_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.make_email_primary(email_id uuid) IS 'Your primary email is where we''ll notify of account events; other emails may be used for discovery or login. Use this when you''re changing your email address.';


--
-- Name: media_font_metadata; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.media_font_metadata (
    font_media_id uuid NOT NULL,
    family text NOT NULL,
    category text DEFAULT 'sans'::text NOT NULL,
    source text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT media_font_metadata_category_check CHECK ((category = ANY (ARRAY['sans'::text, 'serif'::text, 'display'::text, 'mono'::text]))),
    CONSTRAINT media_font_metadata_family_check CHECK (((length(family) >= 1) AND (length(family) <= 200))),
    CONSTRAINT media_font_metadata_source_check CHECK ((source = ANY (ARRAY['google'::text, 'upload'::text, 'system'::text])))
);


--
-- Name: TABLE media_font_metadata; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.media_font_metadata IS 'A font family available to the organization that owns the stylesheet media.';


--
-- Name: media_font_metadata_css_url(app_public.media_font_metadata); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.media_font_metadata_css_url(f app_public.media_font_metadata) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select '/media/data/' || m.media_name from app_public.medias m where m.id = f.font_media_id;
$$;


--
-- Name: medias; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.medias (
    id uuid DEFAULT public.uuid_generate_v7() NOT NULL,
    media_name text NOT NULL,
    file_size bigint,
    file_offset integer NOT NULL,
    original_name text,
    file_extension text,
    organization_id uuid NOT NULL,
    creator_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    s3_upload_id text,
    is_complete boolean DEFAULT false NOT NULL,
    is_user_uploaded boolean DEFAULT true NOT NULL,
    tags text[] DEFAULT '{}'::text[] NOT NULL,
    deleted_at timestamp with time zone
);


--
-- Name: COLUMN medias.deleted_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.medias.deleted_at IS '@omit
When it was deleted. A file a recording shows is kept, so the recording still plays; it is hidden everywhere else.';


--
-- Name: medias_is_font_stylesheet(app_public.medias); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.medias_is_font_stylesheet(m app_public.medias) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from app_public.media_font_metadata f where f.font_media_id = m.id
  );
$$;


--
-- Name: merge_onboarding_data(jsonb); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.merge_onboarding_data(patch jsonb) RETURNS app_public.users
    LANGUAGE plpgsql
    AS $$
declare
  v_user app_public.users;
begin
  -- Anything else would turn the saved answers into a list
  if jsonb_typeof(patch) is distinct from 'object' then
    raise exception 'Onboarding data must be an object' using errcode = '22023';
  end if;
  update app_public.users
    set onboarding_data = onboarding_data || patch
    where id = app_public.current_user_id()
    returning * into v_user;
  return v_user;
end;
$$;


--
-- Name: FUNCTION merge_onboarding_data(patch jsonb); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.merge_onboarding_data(patch jsonb) IS 'Merges the given keys into the current user''s onboarding data.';


--
-- Name: organization_fonts(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organization_fonts(organization_id uuid) RETURNS SETOF app_public.media_font_metadata
    LANGUAGE sql STABLE
    AS $$
  select f.*
  from app_public.media_font_metadata f
  where app_hidden.is_font_of_organization(f.font_media_id, organization_fonts.organization_id)
  order by lower(f.family);
$$;


--
-- Name: FUNCTION organization_fonts(organization_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.organization_fonts(organization_id uuid) IS 'The font families available to an organization.';


--
-- Name: organization_for_invitation(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organization_for_invitation(invitation_id uuid, code text DEFAULT NULL::text) RETURNS app_public.organizations
    LANGUAGE plpgsql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_invitation app_public.organization_invitations;
  v_organization app_public.organizations;
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to accept an invitation' using errcode = 'LOGIN';
  end if;

  select * into v_invitation from app_public.organization_invitations where id = invitation_id;

  if v_invitation is null then
    raise exception 'We could not find that invitation' using errcode = 'NTFND';
  end if;

  if v_invitation.user_id is not null then
    if v_invitation.user_id is distinct from app_public.current_user_id() then
      raise exception 'That invitation is not for you' using errcode = 'DNIED';
    end if;
  else
    if v_invitation.code is distinct from code then
      raise exception 'Incorrect invitation code' using errcode = 'DNIED';
    end if;
  end if;

  select * into v_organization from app_public.organizations where id = v_invitation.organization_id;

  return v_organization;
end;
$$;


--
-- Name: organizations_billing_info(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_billing_info(org app_public.organizations) RETURNS app_public.organization_billing_info
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select
    case
      when coalesce(b.lifetime_room_count, 0) > 0 then 'business'
      when sp.id is not null then 'business'
      else coalesce(b.plan, 'free')
    end::text,
    b.stripe_subscription_status,
    b.stripe_current_period_end,
    coalesce(b.subscribed_room_count, 0),
    coalesce(b.billing_interval, 'month')::text,
    coalesce(b.cancel_at_period_end, false),
    b.cancel_at,
    coalesce(b.lifetime_room_count, 0),
    greatest(
      coalesce(b.subscribed_room_count, 0) + coalesce(b.lifetime_room_count, 0),
      case when sp.id is not null then 1 else 0 end
    ),
    sp.id is not null
  from app_public.organizations o
  left join app_private.organization_billing b on b.organization_id = o.id
  left join app_private.organization_sponsorships sp
    on sp.organization_id = o.id and sp.ended_at is null
  where o.id = org.id
    and o.id in (
      select app_public.current_user_member_organization_ids()
    );
$$;


--
-- Name: FUNCTION organizations_billing_info(org app_public.organizations); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.organizations_billing_info(org app_public.organizations) IS 'Current billing plan and Stripe subscription status for the organization. `plan` reflects effective entitlement, so a Lifetime purchase or an active sponsorship reads as ''business'' with no active subscription.';


--
-- Name: organizations_billing_url(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_billing_url(org app_public.organizations) RETURNS text
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select rtrim(c.host, '/') || '/o/' || c.target_organization_slug || '/billing'
  from app_public.cloud_connections c
  where c.organization_id = org.id
    and c.target_organization_slug is not null
    and org.id in (select app_public.current_user_member_organization_ids());
$$;


--
-- Name: FUNCTION organizations_billing_url(org app_public.organizations); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.organizations_billing_url(org app_public.organizations) IS 'The billing page of the linked cloud organization, or null to use this server''s own.';


--
-- Name: organizations_current_user_is_billing_contact(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_current_user_is_billing_contact(org app_public.organizations) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  select exists(
    select 1
    from app_public.organization_memberships
    where organization_id = org.id
    and user_id = app_public.current_user_id()
    and is_billing_contact is true
  )
$$;


--
-- Name: organizations_current_user_is_owner(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_current_user_is_owner(org app_public.organizations) RETURNS boolean
    LANGUAGE sql STABLE
    AS $$
  select exists(
    select 1
    from app_public.organization_memberships
    where organization_id = org.id
    and user_id = app_public.current_user_id()
    and is_owner is true
  )
$$;


--
-- Name: organizations_plan(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_plan(org app_public.organizations) RETURNS text
    LANGUAGE sql STABLE
    AS $$
  -- Members only: it tells whether the organization pays
  select app_hidden.organization_plan(org.id)
  where org.id in (select app_public.current_user_member_organization_ids());
$$;


--
-- Name: FUNCTION organizations_plan(org app_public.organizations); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.organizations_plan(org app_public.organizations) IS 'The plan its limits come from: ''free'' or ''business''. Null when unknown, which means no limits.';


--
-- Name: organizations_public_search(text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_public_search(search_string text) RETURNS SETOF app_public.organizations
    LANGUAGE sql STABLE
    AS $$
  select * from app_public.organizations o where o.is_public is true AND o.name ILIKE '%' || search_string || '%';
$$;


--
-- Name: organizations_screen_limit(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_screen_limit(org app_public.organizations) RETURNS integer
    LANGUAGE sql STABLE
    AS $$
  -- Members only: it tells whether the organization pays
  select app_hidden.organization_screen_limit(org.id)
  where org.id in (select app_public.current_user_member_organization_ids());
$$;


--
-- Name: FUNCTION organizations_screen_limit(org app_public.organizations); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.organizations_screen_limit(org app_public.organizations) IS 'How many virtual screens this organization can have, or null for no limit.';


--
-- Name: organizations_sponsorship_application(app_public.organizations); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.organizations_sponsorship_application(org app_public.organizations) RETURNS app_public.sponsorship_application_summary
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select a.status, a.created_at, a.decided_at
  from app_private.sponsorship_applications a
  where a.organization_id = org.id
    and org.id in (select app_public.current_user_member_organization_ids())
  -- A pending application always wins, otherwise the most recent decision
  order by (a.status = 'pending') desc, a.created_at desc
  limit 1;
$$;


--
-- Name: FUNCTION organizations_sponsorship_application(org app_public.organizations); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.organizations_sponsorship_application(org app_public.organizations) IS 'The latest sponsorship application for this organization, if any.';


--
-- Name: project_by_org_and_slug(text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.project_by_org_and_slug(p_org_slug text, p_project_slug text) RETURNS app_public.projects
    LANGUAGE sql STABLE
    AS $$
  select p.*
  from app_public.projects p
  where p.organization_id = app_hidden.organization_id_by_slug(p_org_slug)
    and p.slug = p_project_slug;
$$;


--
-- Name: FUNCTION project_by_org_and_slug(p_org_slug text, p_project_slug text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.project_by_org_and_slug(p_org_slug text, p_project_slug text) IS 'The project at this org and project slug, if the current visitor may see it.';


--
-- Name: projects_audio_sources(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_audio_sources(project app_public.projects) RETURNS SETOF app_public.capture_sources
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select * from app_public.capture_sources s
   where s.project_id = project.id and s.removed_at is null and s.kind = 'audio'
   order by s.created_at, s.id;
$$;


--
-- Name: FUNCTION projects_audio_sources(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_audio_sources(project app_public.projects) IS 'The audio devices that record with this project, on any computer, on or off, oldest first.';


--
-- Name: projects_auto_capture_skipped(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_auto_capture_skipped(project app_public.projects) RETURNS boolean
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists (
    select 1 from app_public.capture_takes t
     where t.project_id = project.id and t.is_planned and t.cancelled_at is not null
  ) and coalesce(upper(app_hidden.capture_window(project)) > now(), false);
$$;


--
-- Name: FUNCTION projects_auto_capture_skipped(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_auto_capture_skipped(project app_public.projects) IS 'Someone said not to record this project from its category, and its time hasn''t passed.';


--
-- Name: projects_auto_capture_starts_at(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_auto_capture_starts_at(project app_public.projects) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select lower(app_hidden.auto_capture_window(project));
$$;


--
-- Name: FUNCTION projects_auto_capture_starts_at(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_auto_capture_starts_at(project app_public.projects) IS 'When recording starts from the project''s category, if it will.';


--
-- Name: projects_auto_capture_stops_at(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_auto_capture_stops_at(project app_public.projects) RETURNS timestamp with time zone
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select upper(app_hidden.auto_capture_window(project));
$$;


--
-- Name: FUNCTION projects_auto_capture_stops_at(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_auto_capture_stops_at(project app_public.projects) IS 'When recording from the project''s category stops, if it will.';


--
-- Name: projects_cameras(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_cameras(project app_public.projects) RETURNS SETOF app_public.capture_sources
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select * from app_public.capture_sources s
   where s.project_id = project.id and s.removed_at is null and s.kind = 'camera'
   order by s.created_at, s.id;
$$;


--
-- Name: FUNCTION projects_cameras(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_cameras(project app_public.projects) IS 'The devices used as cameras for this project, on or off, oldest first.';


--
-- Name: projects_current_capture_take(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_current_capture_take(project app_public.projects) RETURNS app_public.capture_takes
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select * from app_public.capture_takes t
   where t.project_id = project.id
     and t.started_at <= now() and t.stopped_at is null and t.cancelled_at is null
     and (t.stops_at is null or t.stops_at > now())
   order by t.started_at
   limit 1;
$$;


--
-- Name: FUNCTION projects_current_capture_take(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_current_capture_take(project app_public.projects) IS 'The recording going on now, if there is one.';


--
-- Name: projects_planned_capture_takes(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_planned_capture_takes(project app_public.projects) RETURNS SETOF app_public.capture_takes
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select * from app_public.capture_takes t
   where t.project_id = project.id
     and t.is_planned and t.cancelled_at is null
     and t.started_at > now()
   order by t.started_at;
$$;


--
-- Name: FUNCTION projects_planned_capture_takes(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_planned_capture_takes(project app_public.projects) IS 'Recordings set by hand that haven''t started yet, soonest first.';


--
-- Name: projects_started_capture_takes(app_public.projects); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.projects_started_capture_takes(project app_public.projects) RETURNS SETOF app_public.capture_takes
    LANGUAGE sql STABLE
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select * from app_public.capture_takes t
   where t.project_id = project.id
     and t.cancelled_at is null
     and t.started_at <= now()
   order by t.started_at desc;
$$;


--
-- Name: FUNCTION projects_started_capture_takes(project app_public.projects); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.projects_started_capture_takes(project app_public.projects) IS 'Recordings that have started, the latest first: the one going on now, then past ones.';


--
-- Name: register_capture_camera(uuid, text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.register_capture_camera(project_id uuid, device_key text, label text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  project app_public.projects;
begin
  project := app_hidden.lock_project_for_capture_source(project_id);
  return app_hidden.claim_capture_source(project.organization_id, project.id, device_key, label);
end;
$$;


--
-- Name: FUNCTION register_capture_camera(project_id uuid, device_key text, label text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.register_capture_camera(project_id uuid, device_key text, label text) IS 'Makes this device a camera for the project. Returns the credential it records with.';


--
-- Name: register_capture_source(uuid, text, text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.register_capture_source(project_id uuid, device_key text, label text, kind text) RETURNS text
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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


--
-- Name: FUNCTION register_capture_source(project_id uuid, device_key text, label text, kind text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.register_capture_source(project_id uuid, device_key text, label text, kind text) IS 'Makes this device a camera or audio interface for the project. Returns the credential it records with.';


--
-- Name: screens; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.screens (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    name text NOT NULL,
    slug public.citext NOT NULL,
    current_project_id uuid,
    current_renderer_id text DEFAULT '1'::text NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    registered_guest_enabled boolean DEFAULT false NOT NULL,
    registered_guest_on_empty_policy app_public.screen_on_empty_policy DEFAULT 'request'::app_public.screen_on_empty_policy NOT NULL,
    registered_guest_on_takeover_policy app_public.screen_on_takeover_policy DEFAULT 'request'::app_public.screen_on_takeover_policy NOT NULL,
    registered_guest_on_takeover_after_seconds integer,
    anon_guest_enabled boolean DEFAULT false NOT NULL,
    anon_guest_on_empty_policy app_public.screen_on_empty_policy DEFAULT 'request'::app_public.screen_on_empty_policy NOT NULL,
    anon_guest_on_takeover_policy app_public.screen_on_takeover_policy DEFAULT 'request'::app_public.screen_on_takeover_policy NOT NULL,
    anon_guest_on_takeover_after_seconds integer,
    idle_policy app_public.screen_idle_policy DEFAULT 'do_nothing'::app_public.screen_idle_policy NOT NULL,
    idle_after_seconds integer,
    unassign_after_idle_seconds integer,
    show_bar_on_idle boolean DEFAULT false NOT NULL,
    code public.citext NOT NULL
);


--
-- Name: TABLE screens; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.screens IS 'A persistent display identity in an organization. Configured once on the device, then any project can be assigned to it remotely.
@cloudSync';


--
-- Name: COLUMN screens.current_project_id; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.current_project_id IS 'Project currently shown on this screen, or NULL if idle.
@omit update';


--
-- Name: COLUMN screens.current_renderer_id; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.current_renderer_id IS 'Which renderer slot inside the assigned project to render.';


--
-- Name: COLUMN screens.registered_guest_enabled; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.registered_guest_enabled IS 'Master switch for the registered-guest path on this screen. When false, registered guests cannot sign in or claim control regardless of the on_empty/on_takeover policies.';


--
-- Name: COLUMN screens.registered_guest_on_empty_policy; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.registered_guest_on_empty_policy IS 'Registered guests claiming a vacant seat (consulted only when registered_guest_enabled = true). allow | request.';


--
-- Name: COLUMN screens.registered_guest_on_takeover_policy; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.registered_guest_on_takeover_policy IS 'Registered guests requesting control while another session holds the seat (consulted only when registered_guest_enabled = true). allow | request | timer.';


--
-- Name: COLUMN screens.registered_guest_on_takeover_after_seconds; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.registered_guest_on_takeover_after_seconds IS 'For registered_guest_on_takeover_policy = ''timer'', how many seconds the active controller has to respond before the takeover is auto-granted.';


--
-- Name: COLUMN screens.anon_guest_enabled; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.anon_guest_enabled IS 'Master switch for the anonymous-guest path on this screen. When false, anonymous guests cannot sign in or claim control regardless of the on_empty/on_takeover policies.';


--
-- Name: COLUMN screens.anon_guest_on_empty_policy; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.anon_guest_on_empty_policy IS 'Anonymous guests claiming a vacant seat (consulted only when anon_guest_enabled = true). allow | request.';


--
-- Name: COLUMN screens.anon_guest_on_takeover_policy; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.anon_guest_on_takeover_policy IS 'Anonymous guests requesting control while another session holds the seat (consulted only when anon_guest_enabled = true). allow | request | timer.';


--
-- Name: COLUMN screens.anon_guest_on_takeover_after_seconds; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.anon_guest_on_takeover_after_seconds IS 'For anon_guest_on_takeover_policy = ''timer'', how many seconds the active controller has to respond before the takeover is auto-granted.';


--
-- Name: COLUMN screens.idle_policy; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.idle_policy IS 'What happens to the active controller seat when it stops sending input. do_nothing | unassign.';


--
-- Name: COLUMN screens.idle_after_seconds; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.idle_after_seconds IS 'Seconds from last input after which the seat is considered idle.';


--
-- Name: COLUMN screens.unassign_after_idle_seconds; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.unassign_after_idle_seconds IS 'Additional seconds after the seat becomes idle before it is auto-unassigned. Only consulted when idle_policy = ''unassign''.';


--
-- Name: COLUMN screens.show_bar_on_idle; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.show_bar_on_idle IS 'When true, the renderer overlays an idle indicator bar once the seat is past idle_after_seconds.';


--
-- Name: COLUMN screens.code; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.screens.code IS '@omit create
Short, globally-unique code visitors can type at /connect to reach this screen''s control page';


--
-- Name: release_screen_control(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.release_screen_control(screen_id uuid) RETURNS app_public.screens
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  result app_public.screens;
  guest_id uuid;
begin
  if not app_private.current_session_can_control_screen(screen_id) then
    raise exception 'You do not have control of this screen' using errcode = 'NACES';
  end if;

  -- Remove active controller
  delete from app_public.screen_active_controllers ac
  where ac.screen_id = release_screen_control.screen_id
  returning ac.screen_guest_session_id into guest_id;

  if guest_id is not null then
    -- Revoke session too
    delete from app_public.screen_guest_sessions where id = guest_id;
  end if;
  
  update app_public.screens
  set current_project_id = null
  where id = release_screen_control.screen_id
  returning * into result;

  if not found then
    raise exception 'Screen not found' using errcode = 'NTFND';
  end if;

  return result;
end;
$$;


--
-- Name: remove_capture_source(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.remove_capture_source(source_id uuid) RETURNS app_public.capture_sources
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s where s.id = source_id;
  if source.id is null then
    raise exception 'Device not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  update app_public.capture_sources s set is_enabled = false, removed_at = now()
   where s.id = source.id
  returning * into source;
  -- The sign-out trigger deletes its secret
  return source;
end;
$$;


--
-- Name: FUNCTION remove_capture_source(source_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.remove_capture_source(source_id uuid) IS 'Removes a camera or audio device from the project and signs it out. Its recordings are kept.';


--
-- Name: remove_from_organization(uuid, uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.remove_from_organization(organization_id uuid, user_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_my_membership app_public.organization_memberships;
begin
  select * into v_my_membership
    from app_public.organization_memberships
    where organization_memberships.organization_id = remove_from_organization.organization_id
    and organization_memberships.user_id = app_public.current_user_id();

  if (v_my_membership is null) then
    -- I'm not a member of that organization
    return;
  elsif v_my_membership.is_owner then
    if remove_from_organization.user_id <> app_public.current_user_id() then
      -- Delete it
    else
      -- Need to transfer ownership before I can leave
      return;
    end if;
  elsif v_my_membership.user_id = user_id then
    -- Delete it
  else
    -- Not allowed to delete it
    return;
  end if;

  if v_my_membership.is_billing_contact then
    update app_public.organization_memberships
      set is_billing_contact = false
      where id = v_my_membership.id
      returning * into v_my_membership;
    update app_public.organization_memberships
      set is_billing_contact = true
      where organization_memberships.organization_id = remove_from_organization.organization_id
      and organization_memberships.is_owner;
  end if;

  delete from app_public.organization_memberships
    where organization_memberships.organization_id = remove_from_organization.organization_id
    and organization_memberships.user_id = remove_from_organization.user_id;

end;
$$;


--
-- Name: rename_capture_source(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.rename_capture_source(source_id uuid, label text) RETURNS app_public.capture_sources
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s where s.id = source_id;
  if source.id is null then
    raise exception 'Device not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  if length(trim(label)) not between 1 and 100 then
    raise exception 'Give it a name of up to 100 characters' using errcode = 'CHECK';
  end if;
  update app_public.capture_sources s set label = trim(rename_capture_source.label)
   where s.id = source.id
  returning * into source;
  return source;
end;
$$;


--
-- Name: FUNCTION rename_capture_source(source_id uuid, label text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.rename_capture_source(source_id uuid, label text) IS 'Renames a camera or audio device.';


--
-- Name: categories; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.categories (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    organization_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    recurrence text,
    recurrence_anchor date,
    start_time time without time zone,
    duration_minutes integer,
    template_project_id uuid,
    sort_order integer NOT NULL,
    show_in_filter boolean DEFAULT true NOT NULL,
    is_default boolean DEFAULT false NOT NULL,
    auto_create_projects boolean DEFAULT false NOT NULL,
    auto_created_through date,
    auto_present boolean DEFAULT false NOT NULL,
    auto_present_screen_ids uuid[] DEFAULT '{}'::uuid[] NOT NULL,
    auto_present_lead_minutes integer DEFAULT 30 NOT NULL,
    auto_presented_through timestamp with time zone,
    capture_auto_record boolean DEFAULT false NOT NULL,
    capture_lead_minutes integer DEFAULT 15 NOT NULL,
    capture_trail_minutes integer DEFAULT 30 NOT NULL,
    CONSTRAINT categories_auto_present_lead_minutes_check CHECK (((auto_present_lead_minutes >= 0) AND (auto_present_lead_minutes <= 720))),
    CONSTRAINT categories_capture_lead_minutes_check CHECK (((capture_lead_minutes >= 0) AND (capture_lead_minutes <= 240))),
    CONSTRAINT categories_capture_trail_minutes_check CHECK (((capture_trail_minutes >= 0) AND (capture_trail_minutes <= 240))),
    CONSTRAINT categories_duration_minutes_check CHECK (((duration_minutes IS NULL) OR ((duration_minutes >= 1) AND (duration_minutes <= 1440)))),
    CONSTRAINT categories_recurrence_check CHECK (((recurrence IS NULL) OR ((recurrence ~ '^FREQ='::text) AND (length(recurrence) <= 200))))
);


--
-- Name: TABLE categories; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.categories IS 'Categories data
@cloudSync
@cloudSyncOmit auto_created_through auto_presented_through';


--
-- Name: COLUMN categories.recurrence; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.recurrence IS 'When projects in this category happen, as an RFC 5545 RRULE (e.g. FREQ=WEEKLY;BYDAY=SU).';


--
-- Name: COLUMN categories.recurrence_anchor; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.recurrence_anchor IS 'A day the cadence lands on, so "every 2 weeks" knows which weeks.';


--
-- Name: COLUMN categories.start_time; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.start_time IS 'Usual start time, in the organization''s local time.';


--
-- Name: COLUMN categories.duration_minutes; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.duration_minutes IS 'Usual length in minutes.';


--
-- Name: COLUMN categories.template_project_id; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.template_project_id IS 'New projects in this category start as a copy of this project.';


--
-- Name: COLUMN categories.sort_order; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.sort_order IS '@hasDefault
Position of this category in its organization''s list, lowest first.';


--
-- Name: COLUMN categories.show_in_filter; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.show_in_filter IS 'Whether this category gets its own quick filter on the projects page.';


--
-- Name: COLUMN categories.is_default; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.is_default IS 'New projects start in this category when none is picked. At most one per organization.';


--
-- Name: COLUMN categories.auto_create_projects; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.auto_create_projects IS 'Make the next project in this category the day after the last one, from its schedule.';


--
-- Name: COLUMN categories.auto_created_through; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.auto_created_through IS '@omit
The latest date a project was made for automatically, so one that was deleted isn''t made again.';


--
-- Name: COLUMN categories.auto_present; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.auto_present IS 'Before each project in this category starts, show it on `auto_present_screen_ids`.';


--
-- Name: COLUMN categories.auto_present_lead_minutes; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.auto_present_lead_minutes IS 'How many minutes before the start to switch the screens.';


--
-- Name: COLUMN categories.auto_presented_through; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.auto_presented_through IS '@omit
Start of the last project shown, so each is switched to once.';


--
-- Name: COLUMN categories.capture_auto_record; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.capture_auto_record IS 'Record each project in this category at its time.';


--
-- Name: COLUMN categories.capture_lead_minutes; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.capture_lead_minutes IS 'How many minutes before a project''s time recording starts.';


--
-- Name: COLUMN categories.capture_trail_minutes; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.categories.capture_trail_minutes IS 'How many minutes after a project ends recording carries on.';


--
-- Name: reorder_categories(uuid[]); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.reorder_categories(category_ids uuid[]) RETURNS SETOF app_public.categories
    LANGUAGE sql
    AS $$
  update app_public.categories c
    set sort_order = ids.idx - 1
    from unnest(category_ids) with ordinality as ids(id, idx)
    where c.id = ids.id
  returning c.*;
$$;


--
-- Name: FUNCTION reorder_categories(category_ids uuid[]); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.reorder_categories(category_ids uuid[]) IS 'Sets the order of the given categories to the order of the array.';


--
-- Name: request_account_deletion(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.request_account_deletion() RETURNS boolean
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user_email app_public.user_emails;
  v_token text;
  v_token_max_duration interval = interval '3 days';
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to delete your account' using errcode = 'LOGIN';
  end if;

  -- Get the email to send account deletion token to
  select * into v_user_email
    from app_public.user_emails
    where user_id = app_public.current_user_id()
    order by is_primary desc, is_verified desc, id desc
    limit 1;

  -- Fetch or generate token
  update app_private.user_secrets
  set
    delete_account_token = (
      case
      when delete_account_token is null or delete_account_token_generated < NOW() - v_token_max_duration
      then encode(gen_random_bytes(7), 'hex')
      else delete_account_token
      end
    ),
    delete_account_token_generated = (
      case
      when delete_account_token is null or delete_account_token_generated < NOW() - v_token_max_duration
      then now()
      else delete_account_token_generated
      end
    )
  where user_id = app_public.current_user_id()
  returning delete_account_token into v_token;

  -- Trigger email send
  perform graphile_worker.add_job('user__send_delete_account_email', json_build_object('email', v_user_email.email::text, 'token', v_token));
  return true;
end;
$$;


--
-- Name: FUNCTION request_account_deletion(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.request_account_deletion() IS 'Begin the account deletion flow by requesting the confirmation email';


--
-- Name: request_join_to_organization(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.request_join_to_organization(organization_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user app_public.users;
begin
  -- Are we logged in
  if app_public.current_user_id() is null then
    raise exception 'You must log in to request to join an organization' using errcode = 'LOGIN';
  end if;

  select * into v_user from app_public.users where id = app_public.current_user_id();

  if not v_user.is_verified then
    raise exception 'You must verify your account to request to join an organization' using errcode = 'VRFY2';
  end if;

  if exists(
    select 1 from app_public.organization_memberships
      where organization_memberships.organization_id = request_join_to_organization.organization_id
      and organization_memberships.user_id = app_public.current_user_id()
  ) then
    raise exception 'Cannot join this organization since user is already a member' using errcode = 'ISMBR';
  end if;

  -- Request to join
  insert into app_public.organization_join_requests(organization_id, user_id)
    values (request_join_to_organization.organization_id, app_public.current_user_id());
end;
$$;


--
-- Name: reschedule_capture(uuid, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.reschedule_capture(take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) RETURNS app_public.capture_takes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION reschedule_capture(take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.reschedule_capture(take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) IS 'Moves a scheduled recording that hasn''t started yet.';


--
-- Name: resend_email_verification_code(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.resend_email_verification_code(email_id uuid) RETURNS boolean
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if exists(
    select 1
    from app_public.user_emails
    where user_emails.id = email_id
    and user_id = app_public.current_user_id()
    and is_verified is false
  ) then
    perform graphile_worker.add_job('user_emails__send_verification', json_build_object('id', email_id));
    return true;
  end if;
  return false;
end;
$$;


--
-- Name: FUNCTION resend_email_verification_code(email_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.resend_email_verification_code(email_id uuid) IS 'If you didn''t receive the verification code for this email, we can resend it. We silently cap the rate of resends on the backend, so calls to this function may not result in another email being sent if it has been called recently.';


--
-- Name: save_organization_look(uuid, text, jsonb, uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.save_organization_look(organization_id uuid, key text, look jsonb, project_id uuid DEFAULT NULL::uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION save_organization_look(organization_id uuid, key text, look jsonb, project_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.save_organization_look(organization_id uuid, key text, look jsonb, project_id uuid) IS 'Saves a look for every project in the organization. `project_id` is the project it was edited in, which already has it.';


--
-- Name: save_organization_output(uuid, text, jsonb, uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.save_organization_output(organization_id uuid, key text, output jsonb, project_id uuid DEFAULT NULL::uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION save_organization_output(organization_id uuid, key text, output jsonb, project_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.save_organization_output(organization_id uuid, key text, output jsonb, project_id uuid) IS 'Saves an output for every project in the organization. `project_id` is the project it was edited in, which already has it.';


--
-- Name: schedule_capture(uuid, timestamp with time zone, timestamp with time zone); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.schedule_capture(project_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) RETURNS app_public.capture_takes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION schedule_capture(project_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.schedule_capture(project_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) IS 'Schedules a recording of the project between `starts_at` and `stops_at`.';


--
-- Name: screen_by_code(text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.screen_by_code(p_code text) RETURNS app_public.screen_by_code_result
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select o.slug, s.slug
    from app_public.screens s
    join app_public.organizations o on o.id = s.organization_id
   where s.code = p_code
   limit 1;
$$;


--
-- Name: FUNCTION screen_by_code(p_code text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.screen_by_code(p_code text) IS 'Resolve a screen access code to the slugs needed to navigate to its control page. Returns null when the code does not match any screen.';


--
-- Name: screen_login_metadata(text, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.screen_login_metadata(p_org_slug text, p_screen_slug text) RETURNS app_public.screen_login_info
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select
    o.id,
    o.name,
    o.slug,
    s.id,
    s.name,
    s.slug,
    s.anon_guest_enabled as allows_anon,
    s.registered_guest_enabled as allows_registered
  from app_public.screens s
  join app_public.organizations o on o.id = s.organization_id
  where o.slug = p_org_slug
    and s.slug = p_screen_slug
    and (s.anon_guest_enabled or s.registered_guest_enabled);
$$;


--
-- Name: FUNCTION screen_login_metadata(p_org_slug text, p_screen_slug text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.screen_login_metadata(p_org_slug text, p_screen_slug text) IS 'Get the data required to login as guest.';


--
-- Name: screens_over_cloud_limit(app_public.screens); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.screens_over_cloud_limit(screen app_public.screens) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select exists (
    select 1
    from app_public.cloud_connections c
    join app_private.cloud_sync_rejections r on r.cloud_connection_id = c.id
    where c.organization_id = screen.organization_id
      and r.entity = 'app_public.screens'
      and r.row_key = jsonb_build_object('slug', screen.slug)
      and r.code = 'LIMIT'
  )
  and screen.organization_id in (select app_public.current_user_member_organization_ids());
$$;


--
-- Name: FUNCTION screens_over_cloud_limit(screen app_public.screens); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.screens_over_cloud_limit(screen app_public.screens) IS 'True when the cloud refused this screen because its plan''s screen limit is reached.';


--
-- Name: set_capture_source_enabled(uuid, boolean); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.set_capture_source_enabled(source_id uuid, is_enabled boolean) RETURNS app_public.capture_sources
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  source app_public.capture_sources;
begin
  select * into source from app_public.capture_sources s
   where s.id = source_id and s.removed_at is null;
  if source.id is null then
    raise exception 'Device not found' using errcode = 'NTFND';
  end if;
  perform app_hidden.lock_project_for_capture(source.project_id);
  update app_public.capture_sources s set is_enabled = set_capture_source_enabled.is_enabled
   where s.id = source.id and s.is_enabled <> set_capture_source_enabled.is_enabled;
  select * into source from app_public.capture_sources s where s.id = source_id;
  return source;
end;
$$;


--
-- Name: FUNCTION set_capture_source_enabled(source_id uuid, is_enabled boolean); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.set_capture_source_enabled(source_id uuid, is_enabled boolean) IS 'Turns a camera or audio device on or off. Off, it doesn''t record with the project.';


--
-- Name: set_capture_stop(uuid, timestamp with time zone); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.set_capture_stop(take_id uuid, stops_at timestamp with time zone DEFAULT NULL::timestamp with time zone) RETURNS app_public.capture_takes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION set_capture_stop(take_id uuid, stops_at timestamp with time zone); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.set_capture_stop(take_id uuid, stops_at timestamp with time zone) IS 'Changes when a recording stops, or with `stops_at` left out, makes it go on until someone presses Stop.';


--
-- Name: set_email_subscription_by_token(text, app_public.email_category, boolean); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.set_email_subscription_by_token(token text, category app_public.email_category, subscribed boolean) RETURNS boolean
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user_id uuid;
begin
  select user_id into v_user_id
    from app_private.user_secrets
    where email_unsubscribe_token = token;

  if v_user_id is null then
    return false;
  end if;

  perform app_private.set_email_subscription(v_user_id, category, subscribed);
  return true;
end;
$$;


--
-- Name: FUNCTION set_email_subscription_by_token(token text, category app_public.email_category, subscribed boolean); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.set_email_subscription_by_token(token text, category app_public.email_category, subscribed boolean) IS '@resultFieldName success
Subscribe or unsubscribe using the link from an email, without logging in.';


--
-- Name: set_existing_project_to_screen(uuid, uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.set_existing_project_to_screen(screen_id uuid, project_id uuid DEFAULT NULL::uuid, renderer_id text DEFAULT NULL::text) RETURNS app_public.screens
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION set_existing_project_to_screen(screen_id uuid, project_id uuid, renderer_id text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.set_existing_project_to_screen(screen_id uuid, project_id uuid, renderer_id text) IS 'Shows a project on a screen. With `renderer_id`, also picks which output; otherwise the screen keeps its output.';


--
-- Name: user_email_preferences; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.user_email_preferences (
    user_id uuid NOT NULL,
    category app_public.email_category NOT NULL,
    subscribed boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE user_email_preferences; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.user_email_preferences IS 'Optional email categories a user has opted in or out of. A missing row means subscribed.';


--
-- Name: COLUMN user_email_preferences.subscribed; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.user_email_preferences.subscribed IS 'Whether the user wants to receive emails in this category.';


--
-- Name: set_my_email_subscription(app_public.email_category, boolean); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.set_my_email_subscription(category app_public.email_category, subscribed boolean) RETURNS app_public.user_email_preferences
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
  v_user_id uuid := app_public.current_user_id();
  v_result app_public.user_email_preferences;
begin
  if v_user_id is null then
    raise exception 'You must log in to change your email preferences' using errcode = 'LOGIN';
  end if;

  perform app_private.set_email_subscription(v_user_id, category, subscribed);

  select * into v_result from app_public.user_email_preferences p
    where p.user_id = v_user_id and p.category = set_my_email_subscription.category;
  return v_result;
end;
$$;


--
-- Name: FUNCTION set_my_email_subscription(category app_public.email_category, subscribed boolean); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.set_my_email_subscription(category app_public.email_category, subscribed boolean) IS 'Subscribe or unsubscribe the current user from a category of optional email.';


--
-- Name: skip_auto_capture(uuid, boolean); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.skip_auto_capture(project_id uuid, skip boolean DEFAULT true) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION skip_auto_capture(project_id uuid, skip boolean); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.skip_auto_capture(project_id uuid, skip boolean) IS 'Stops the project''s category from recording it, or with `skip` false lets it again.';


--
-- Name: start_capture(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.start_capture(project_id uuid) RETURNS app_public.capture_takes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION start_capture(project_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.start_capture(project_id uuid) IS 'Starts recording the project, or returns the recording already going.';


--
-- Name: stop_capture(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.stop_capture(take_id uuid) RETURNS app_public.capture_takes
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION stop_capture(take_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.stop_capture(take_id uuid) IS 'Stops a recording. Does nothing if it has already stopped.';


--
-- Name: tg__graphql_subscription(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.tg__graphql_subscription() RETURNS trigger
    LANGUAGE plpgsql
    AS $_$
declare
  v_process_new bool = (TG_OP = 'INSERT' OR TG_OP = 'UPDATE');
  v_process_old bool = (TG_OP = 'UPDATE' OR TG_OP = 'DELETE');
  v_event text = TG_ARGV[0];
  v_topic_template text = TG_ARGV[1];
  v_attribute text = TG_ARGV[2];
  v_record record;
  v_sub text;
  v_topic text;
  v_i int = 0;
  v_last_topic text;
begin
  for v_i in 0..1 loop
    if (v_i = 0) and v_process_new is true then
      v_record = new;
    elsif (v_i = 1) and v_process_old is true then
      v_record = old;
    else
      continue;
    end if;
     if v_attribute is not null then
      execute 'select $1.' || quote_ident(v_attribute)
        using v_record
        into v_sub;
    end if;
    if v_sub is not null then
      v_topic = replace(v_topic_template, '$1', v_sub);
    else
      v_topic = v_topic_template;
    end if;
    if v_topic is distinct from v_last_topic then
      -- This if statement prevents us from triggering the same notification twice
      v_last_topic = v_topic;
      perform pg_notify(v_topic, json_build_object(
        'event', v_event,
        'subject', v_sub,
        'id', v_record.id
      )::text);
    end if;
  end loop;
  return v_record;
end;
$_$;


--
-- Name: FUNCTION tg__graphql_subscription(); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.tg__graphql_subscription() IS 'This function enables the creation of simple focussed GraphQL subscriptions using database triggers. Read more here: https://www.graphile.org/postgraphile/subscriptions/#custom-subscriptions';


--
-- Name: tg_user_emails__forbid_if_verified(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.tg_user_emails__forbid_if_verified() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if exists(select 1 from app_public.user_emails where email = NEW.email and is_verified is true) then
    raise exception 'An account using that email address has already been created.' using errcode='EMTKN';
  end if;
  return NEW;
end;
$$;


--
-- Name: tg_user_emails__prevent_delete_last_email(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.tg_user_emails__prevent_delete_last_email() RETURNS trigger
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  if exists (
    with remaining as (
      select user_emails.user_id
      from app_public.user_emails
      inner join deleted
      on user_emails.user_id = deleted.user_id
      -- Don't delete last verified email
      where (user_emails.is_verified is true or not exists (
        select 1
        from deleted d2
        where d2.user_id = user_emails.user_id
        and d2.is_verified is true
      ))
      order by user_emails.id asc

      /*
       * Lock this table to prevent race conditions; see:
       * https://www.cybertec-postgresql.com/en/triggers-to-enforce-constraints/
       */
      for update of user_emails
    )
    select 1
    from app_public.users
    where id in (
      select user_id from deleted
      except
      select user_id from remaining
    )
  )
  then
    raise exception 'You must have at least one (verified) email address' using errcode = 'CDLEA';
  end if;

  return null;
end;
$$;


--
-- Name: tg_user_emails__verify_account_on_verified(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.tg_user_emails__verify_account_on_verified() RETURNS trigger
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  update app_public.users set is_verified = true where id = new.user_id and is_verified is false;
  return new;
end;
$$;


--
-- Name: tg_users__deletion_organization_checks_and_actions(); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.tg_users__deletion_organization_checks_and_actions() RETURNS trigger
    LANGUAGE plpgsql
    AS $$
begin
  -- Their practice space goes with them; it shouldn't block deleting the account
  delete from app_public.organizations
    where is_practice
    and id in (
      select organization_id
      from app_public.organization_memberships
      where user_id = app_public.current_user_id()
      and is_owner is true
    );

  -- Check they're not an organization owner
  if exists(
    select 1
    from app_public.organization_memberships
    where user_id = app_public.current_user_id()
    and is_owner is true
  ) then
    raise exception 'You cannot delete your account until you are not the owner of any organizations.' using errcode = 'OWNER';
  end if;

  -- Reassign billing contact status back to the organization owner
  update app_public.organization_memberships
    set is_billing_contact = true
    where is_owner = true
    and organization_id in (
      select organization_id
      from app_public.organization_memberships my_memberships
      where my_memberships.user_id = app_public.current_user_id()
      and is_billing_contact is true
    );

  return old;
end;
$$;


--
-- Name: transfer_organization_billing_contact(uuid, uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.transfer_organization_billing_contact(organization_id uuid, user_id uuid) RETURNS app_public.organizations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
 v_org app_public.organizations;
begin
  if exists(
    select 1
    from app_public.organization_memberships
    where organization_memberships.user_id = app_public.current_user_id()
    and organization_memberships.organization_id = transfer_organization_billing_contact.organization_id
    and is_owner is true
  ) then
    update app_public.organization_memberships
      set is_billing_contact = true
      where organization_memberships.organization_id = transfer_organization_billing_contact.organization_id
      and organization_memberships.user_id = transfer_organization_billing_contact.user_id;
    if found then
      update app_public.organization_memberships
        set is_billing_contact = false
        where organization_memberships.organization_id = transfer_organization_billing_contact.organization_id
        and organization_memberships.user_id <> transfer_organization_billing_contact.user_id
        and is_billing_contact = true;

      select * into v_org from app_public.organizations where id = organization_id;
      return v_org;
    end if;
  end if;
  return null;
end;
$$;


--
-- Name: transfer_organization_ownership(uuid, uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.transfer_organization_ownership(organization_id uuid, user_id uuid) RETURNS app_public.organizations
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
declare
 v_org app_public.organizations;
begin
  if exists(
    select 1
    from app_public.organization_memberships
    where organization_memberships.user_id = app_public.current_user_id()
    and organization_memberships.organization_id = transfer_organization_ownership.organization_id
    and is_owner is true
  ) then
    update app_public.organization_memberships
      set is_owner = true
      where organization_memberships.organization_id = transfer_organization_ownership.organization_id
      and organization_memberships.user_id = transfer_organization_ownership.user_id;
    if found then
      update app_public.organization_memberships
        set is_owner = false
        where organization_memberships.organization_id = transfer_organization_ownership.organization_id
        and organization_memberships.user_id = app_public.current_user_id();

      select * into v_org from app_public.organizations where id = organization_id;
      return v_org;
    end if;
  end if;
  return null;
end;
$$;


--
-- Name: unschedule_capture(uuid); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.unschedule_capture(take_id uuid) RETURNS void
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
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
$$;


--
-- Name: FUNCTION unschedule_capture(take_id uuid); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.unschedule_capture(take_id uuid) IS 'Removes a scheduled recording that hasn''t started yet.';


--
-- Name: update_screen_guest(uuid, text, text, text, boolean); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.update_screen_guest(id uuid, display_name text DEFAULT NULL::text, passcode text DEFAULT NULL::text, email text DEFAULT NULL::text, is_active boolean DEFAULT NULL::boolean) RETURNS app_public.screen_guests
    LANGUAGE plpgsql SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
#variable_conflict use_variable
declare
  result app_public.screen_guests;
  v_user_id uuid := app_public.current_user_id();
  v_entry app_public.screen_guests;
begin
  select sg.* into v_entry
  from app_public.screen_guests sg
  where sg.id = id;

  if v_entry is null then
    raise exception 'Screen guest not found' using errcode = 'NTFND';
  end if;
  if v_user_id is null
     or v_entry.organization_id not in (select app_public.current_user_member_organization_ids())
  then
    raise exception 'You must be a member of the organization to manage guest access' using errcode = 'NACES';
  end if;

  if passcode is not null and length(passcode) < 4 then
    raise exception 'Passcode must be at least 4 characters' using errcode = 'BADPC';
  end if;

  update app_public.screen_guests sg
  set display_name = coalesce(display_name, sg.display_name),
      email = case when email is null then sg.email else nullif(email, '') end,
      passcode_hash = case when passcode is null then sg.passcode_hash else crypt(passcode, gen_salt('bf')) end,
      is_active = coalesce(is_active, sg.is_active),
      updated_at = now()
  where sg.id = id
  returning sg.* into result;

  return result;
end;
$$;


--
-- Name: client_plugin_drafts; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.client_plugin_drafts (
    client_plugin_id uuid NOT NULL,
    source jsonb DEFAULT '{}'::jsonb NOT NULL,
    manifest jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE client_plugin_drafts; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.client_plugin_drafts IS 'Autosaved working copy. Promoted into an immutable client_plugin_versions row on build';


--
-- Name: upsert_client_plugin_draft(uuid, jsonb, jsonb); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.upsert_client_plugin_draft(client_plugin_id uuid, source jsonb, manifest jsonb) RETURNS app_public.client_plugin_drafts
    LANGUAGE sql
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  insert into app_public.client_plugin_drafts (client_plugin_id, source, manifest)
  values (
    upsert_client_plugin_draft.client_plugin_id,
    upsert_client_plugin_draft.source,
    upsert_client_plugin_draft.manifest
  )
  on conflict (client_plugin_id)
  do update set
    source = excluded.source,
    manifest = excluded.manifest
  returning *;
$$;


--
-- Name: FUNCTION upsert_client_plugin_draft(client_plugin_id uuid, source jsonb, manifest jsonb); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.upsert_client_plugin_draft(client_plugin_id uuid, source jsonb, manifest jsonb) IS 'Autosaves the owning organization''s shared draft for a client plugin';


--
-- Name: users_has_password(app_public.users); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.users_has_password(u app_public.users) RETURNS boolean
    LANGUAGE sql STABLE SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
  select (password_hash is not null) from app_private.user_secrets where user_secrets.user_id = u.id and u.id = app_public.current_user_id();
$$;


--
-- Name: users_primary_email(app_public.users); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.users_primary_email(users app_public.users) RETURNS text
    LANGUAGE sql STABLE
    AS $$
  select email from app_public.user_emails where user_id = users.id and is_primary = true
$$;


--
-- Name: verify_email(uuid, text); Type: FUNCTION; Schema: app_public; Owner: -
--

CREATE FUNCTION app_public.verify_email(user_email_id uuid, token text) RETURNS boolean
    LANGUAGE plpgsql STRICT SECURITY DEFINER
    SET search_path TO 'pg_catalog', 'public', 'pg_temp'
    AS $$
begin
  update app_public.user_emails
  set
    is_verified = true,
    is_primary = is_primary or not exists(
      select 1 from app_public.user_emails other_email where other_email.user_id = user_emails.user_id and other_email.is_primary is true
    )
  where id = user_email_id
  and exists(
    select 1 from app_private.user_email_secrets where user_email_secrets.user_email_id = user_emails.id and verification_token = token
  );
  return found;
end;
$$;


--
-- Name: FUNCTION verify_email(user_email_id uuid, token text); Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON FUNCTION app_public.verify_email(user_email_id uuid, token text) IS 'Once you have received a verification token for your email, you may call this mutation with that token to make your email verified.';


--
-- Name: ai_usage; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.ai_usage (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    run_id uuid NOT NULL,
    organization_id uuid,
    user_id uuid,
    feature text NOT NULL,
    profile text,
    model text NOT NULL,
    status text NOT NULL,
    prompt_tokens integer,
    completion_tokens integer,
    total_tokens integer,
    reasoning_tokens integer,
    cached_prompt_tokens integer,
    cache_write_tokens integer,
    tokens_estimated boolean NOT NULL,
    cost_usd numeric,
    provider_response_id text,
    duration_ms integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT ai_usage_status_check CHECK ((status = ANY (ARRAY['completed'::text, 'cancelled'::text, 'failed'::text])))
);


--
-- Name: capture_invites; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_invites (
    token_hash text NOT NULL,
    organization_id uuid NOT NULL,
    project_id uuid NOT NULL,
    created_by uuid,
    expires_at timestamp with time zone NOT NULL
);


--
-- Name: capture_source_secrets; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_source_secrets (
    source_id uuid NOT NULL,
    secret_hash text NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: capture_track_pieces; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_track_pieces (
    track_id uuid NOT NULL,
    seq integer NOT NULL,
    size integer NOT NULL,
    sha256 text NOT NULL,
    received_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT capture_track_pieces_seq_check CHECK ((seq >= 0))
);


--
-- Name: capture_track_uploads; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_track_uploads (
    track_id uuid NOT NULL,
    pieces_recorded integer DEFAULT 0 NOT NULL,
    bytes_recorded bigint DEFAULT 0 NOT NULL,
    pieces_received integer DEFAULT 0 NOT NULL,
    bytes_received bigint DEFAULT 0 NOT NULL,
    contiguous_pieces integer DEFAULT 0 NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    closing_at timestamp with time zone,
    join_status text DEFAULT 'none'::text NOT NULL,
    join_failed_at timestamp with time zone,
    join_retries integer DEFAULT 0 NOT NULL,
    pieces_deleted_at timestamp with time zone,
    CONSTRAINT capture_track_uploads_join_status_check CHECK ((join_status = ANY (ARRAY['none'::text, 'queued'::text, 'running'::text, 'done'::text, 'failed'::text])))
);


--
-- Name: capture_transcript_lines; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_transcript_lines (
    id bigint NOT NULL,
    track_id uuid NOT NULL,
    start_ms integer NOT NULL,
    end_ms integer NOT NULL,
    text text NOT NULL,
    CONSTRAINT capture_transcript_lines_check CHECK ((end_ms >= start_ms))
);


--
-- Name: TABLE capture_transcript_lines; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.capture_transcript_lines IS 'What was said into a mic, as AI heard it. Includes anything said before and after the service.';


--
-- Name: COLUMN capture_transcript_lines.start_ms; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.capture_transcript_lines.start_ms IS 'From the start of the track.';


--
-- Name: capture_transcript_lines_id_seq; Type: SEQUENCE; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_transcript_lines ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app_private.capture_transcript_lines_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: capture_voice_checks; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_voice_checks (
    track_id uuid NOT NULL,
    result text NOT NULL,
    pieces_included integer NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT capture_voice_checks_result_check CHECK ((result = ANY (ARRAY['voice'::text, 'silent'::text, 'no_voice'::text, 'room_mic'::text, 'unreadable'::text])))
);


--
-- Name: TABLE capture_voice_checks; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.capture_voice_checks IS 'Whether each mic of a recording has a voice of its own.';


--
-- Name: COLUMN capture_voice_checks.result; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.capture_voice_checks.result IS 'Only `voice` has parts. A `room_mic` mostly hears what other mics have better.';


--
-- Name: COLUMN capture_voice_checks.pieces_included; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.capture_voice_checks.pieces_included IS 'How much of the track there was. Checked again once there is more.';


--
-- Name: capture_voice_levels; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_voice_levels (
    track_id uuid NOT NULL,
    pieces_included integer NOT NULL,
    voice bytea,
    level bytea
);


--
-- Name: TABLE capture_voice_levels; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.capture_voice_levels IS 'When a mic hears a voice and how loud it is, every 32 ms. Deleted once the mics are compared.';


--
-- Name: COLUMN capture_voice_levels.voice; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.capture_voice_levels.voice IS 'A byte each: 1 for a voice. Null if the track can''t be read, empty if it is silent.';


--
-- Name: COLUMN capture_voice_levels.level; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.capture_voice_levels.level IS 'A 32-bit float each, in dBFS. Null or empty like `voice`.';


--
-- Name: capture_voice_parts; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.capture_voice_parts (
    track_id uuid NOT NULL,
    start_ms integer NOT NULL,
    end_ms integer NOT NULL,
    transcribed_at timestamp with time zone,
    CONSTRAINT capture_voice_parts_check CHECK ((end_ms > start_ms))
);


--
-- Name: TABLE capture_voice_parts; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.capture_voice_parts IS 'When someone speaks or sings into a mic, from the start of its track.';


--
-- Name: COLUMN capture_voice_parts.transcribed_at; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.capture_voice_parts.transcribed_at IS 'Also set when nothing was said. Null while it still needs transcribing.';


--
-- Name: cloud_sync_presence; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.cloud_sync_presence (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    seen_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cloud_sync_rejections; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.cloud_sync_rejections (
    cloud_connection_id uuid NOT NULL,
    entity text NOT NULL,
    row_key jsonb NOT NULL,
    code text,
    reason text NOT NULL,
    rejected_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: cloud_sync_rows; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.cloud_sync_rows (
    cloud_connection_id uuid NOT NULL,
    entity text NOT NULL,
    row_key jsonb NOT NULL,
    cloud_updated_at timestamp with time zone,
    local_updated_at timestamp with time zone,
    synced_value jsonb,
    pull_deferred boolean DEFAULT false NOT NULL,
    push_deferred boolean DEFAULT false NOT NULL
);


--
-- Name: connect_pg_simple_sessions; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.connect_pg_simple_sessions (
    sid character varying NOT NULL,
    sess json NOT NULL,
    expire timestamp without time zone NOT NULL
);


--
-- Name: integration_intents; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.integration_intents (
    id text NOT NULL,
    provider text NOT NULL,
    kind text NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    status text DEFAULT 'pending'::text NOT NULL,
    input jsonb DEFAULT '{}'::jsonb NOT NULL,
    result jsonb,
    error text,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone DEFAULT (now() + '00:15:00'::interval) NOT NULL,
    CONSTRAINT integration_intents_status_check CHECK ((status = ANY (ARRAY['pending'::text, 'done'::text, 'failed'::text])))
);


--
-- Name: organization_billing; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.organization_billing (
    organization_id uuid NOT NULL,
    stripe_customer_id text,
    stripe_subscription_id text,
    stripe_subscription_status text,
    stripe_price_id text,
    stripe_current_period_end timestamp with time zone,
    plan text DEFAULT 'free'::text NOT NULL,
    subscribed_room_count integer DEFAULT 0 NOT NULL,
    billing_interval text DEFAULT 'month'::text NOT NULL,
    cancel_at_period_end boolean DEFAULT false NOT NULL,
    cancel_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    lifetime_room_count integer DEFAULT 0 NOT NULL
);


--
-- Name: organization_lifetime_purchases; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.organization_lifetime_purchases (
    stripe_checkout_session_id text NOT NULL,
    organization_id uuid NOT NULL,
    stripe_payment_intent_id text,
    quantity integer NOT NULL,
    amount_total integer,
    currency text,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: past_session_checks; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.past_session_checks (
    project_id uuid NOT NULL,
    last_update_id bigint NOT NULL,
    screen_count integer NOT NULL,
    checked_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE past_session_checks; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.past_session_checks IS 'What each project had when it was last checked for guesses, so only ones with something new are checked again.';


--
-- Name: past_session_guesses; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.past_session_guesses (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    active_from timestamp with time zone NOT NULL,
    active_to timestamp with time zone NOT NULL,
    changes integer NOT NULL,
    started_at timestamp with time zone,
    ended_at timestamp with time zone,
    dismissed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT past_session_guesses_check CHECK (((started_at IS NULL) = (ended_at IS NULL))),
    CONSTRAINT past_session_guesses_check1 CHECK ((started_at < ended_at))
);


--
-- Name: TABLE past_session_guesses; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.past_session_guesses IS 'Each stretch a project was in use on a real screen, and when we think someone presented in it.';


--
-- Name: COLUMN past_session_guesses.active_from; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.past_session_guesses.active_from IS 'The whole stretch, with any setup or rehearsal.';


--
-- Name: COLUMN past_session_guesses.changes; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.past_session_guesses.changes IS 'How many changes it was guessed from. It is guessed again when more arrive late.';


--
-- Name: COLUMN past_session_guesses.started_at; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.past_session_guesses.started_at IS 'When we think they presented. Null when it did not look like presenting.';


--
-- Name: COLUMN past_session_guesses.dismissed_at; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.past_session_guesses.dismissed_at IS 'Someone said not to suggest it again.';


--
-- Name: project_document_checkpoints; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.project_document_checkpoints (
    id bigint NOT NULL,
    project_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    upto_update_id bigint,
    reason text NOT NULL,
    state bytea NOT NULL,
    state_hash text NOT NULL,
    uid uuid DEFAULT gen_random_uuid() NOT NULL,
    origin text DEFAULT 'local'::text NOT NULL,
    synced_from uuid,
    CONSTRAINT project_document_checkpoints_origin_check CHECK ((origin = ANY (ARRAY['local'::text, 'synced'::text]))),
    CONSTRAINT project_document_checkpoints_reason_check CHECK ((reason = ANY (ARRAY['load'::text, 'interval'::text, 'unload'::text])))
);


--
-- Name: TABLE project_document_checkpoints; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.project_document_checkpoints IS 'Full document state at a moment, so replays need not start from the beginning. Not synced.';


--
-- Name: project_document_checkpoints_id_seq; Type: SEQUENCE; Schema: app_private; Owner: -
--

ALTER TABLE app_private.project_document_checkpoints ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app_private.project_document_checkpoints_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: project_document_updates; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.project_document_updates (
    id bigint NOT NULL,
    uid uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    created_at timestamp with time zone NOT NULL,
    origin text DEFAULT 'local'::text NOT NULL,
    source text NOT NULL,
    author_user_id uuid,
    author_screen_id uuid,
    author_cloud_user_id uuid,
    author_name text,
    update bytea NOT NULL,
    author_kind text,
    synced_from uuid,
    CONSTRAINT project_document_updates_author_kind_check CHECK ((author_kind = ANY (ARRAY['user'::text, 'screen'::text]))),
    CONSTRAINT project_document_updates_origin_check CHECK ((origin = ANY (ARRAY['local'::text, 'synced'::text]))),
    CONSTRAINT project_document_updates_source_check CHECK ((source = ANY (ARRAY['connection'::text, 'server'::text])))
);


--
-- Name: TABLE project_document_updates; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.project_document_updates IS 'Every change to a project document, with when and by whom. Replayed on top of a checkpoint.';


--
-- Name: project_document_updates_id_seq; Type: SEQUENCE; Schema: app_private; Owner: -
--

ALTER TABLE app_private.project_document_updates ALTER COLUMN id ADD GENERATED ALWAYS AS IDENTITY (
    SEQUENCE NAME app_private.project_document_updates_id_seq
    START WITH 1
    INCREMENT BY 1
    NO MINVALUE
    NO MAXVALUE
    CACHE 1
);


--
-- Name: project_recording_sync; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.project_recording_sync (
    project_id uuid NOT NULL,
    cloud_host text NOT NULL,
    cloud_project_id uuid NOT NULL,
    pushed_update_id bigint DEFAULT 0 NOT NULL,
    pushed_checkpoint_id bigint DEFAULT 0 NOT NULL,
    pulled_update_id bigint DEFAULT 0 NOT NULL,
    pulled_checkpoint_id bigint DEFAULT 0 NOT NULL
);


--
-- Name: recording_medias; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.recording_medias (
    project_id uuid NOT NULL,
    media_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: renderer_sessions; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.renderer_sessions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    project_id uuid,
    screen_id uuid,
    user_id uuid,
    renderer_id text DEFAULT '1'::text NOT NULL,
    is_preview boolean DEFAULT false NOT NULL,
    started_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    ended_at timestamp with time zone,
    end_reason text,
    source text DEFAULT 'cloud'::text NOT NULL,
    offline_seconds integer,
    synced_at timestamp with time zone,
    synced_with_project boolean DEFAULT false NOT NULL,
    client text,
    app_version text,
    browser text,
    browser_version text,
    os text,
    device_type text,
    CONSTRAINT renderer_sessions_client_check CHECK ((client = ANY (ARRAY['web'::text, 'studio'::text, 'mobile'::text, 'tv'::text, 'screen_app'::text]))),
    CONSTRAINT renderer_sessions_source_check CHECK ((source = ANY (ARRAY['cloud'::text, 'studio'::text])))
);


--
-- Name: COLUMN renderer_sessions.source; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.renderer_sessions.source IS 'Where the project was served from: the cloud, or Studio in local mode.';


--
-- Name: renderer_session_durations; Type: VIEW; Schema: app_private; Owner: -
--

CREATE VIEW app_private.renderer_session_durations AS
 SELECT rs.id,
    rs.organization_id,
    rs.project_id,
    rs.screen_id,
    rs.user_id,
    rs.renderer_id,
    rs.is_preview,
    rs.started_at,
    rs.last_seen_at,
    rs.ended_at,
    rs.end_reason,
    (o.slug OPERATOR(public.=) 'demo'::public.citext) AS is_demo,
    (EXTRACT(epoch FROM (COALESCE(rs.ended_at, rs.last_seen_at) - rs.started_at)))::integer AS duration_seconds,
    rs.source,
    rs.offline_seconds,
    rs.client,
    rs.app_version,
    rs.browser,
    rs.browser_version,
    rs.os,
    rs.device_type
   FROM (app_private.renderer_sessions rs
     JOIN app_public.organizations o ON ((o.id = rs.organization_id)));


--
-- Name: slide_infos; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.slide_infos (
    media_id uuid NOT NULL,
    page integer NOT NULL,
    text text NOT NULL,
    description text NOT NULL,
    is_private boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE slide_infos; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.slide_infos IS 'What AI read on each page of a PDF, seen by itself.';


--
-- Name: COLUMN slide_infos.media_id; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.slide_infos.media_id IS 'The PDF.';


--
-- Name: COLUMN slide_infos.page; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.slide_infos.page IS 'From 1.';


--
-- Name: COLUMN slide_infos.text; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.slide_infos.text IS 'Word for word.';


--
-- Name: COLUMN slide_infos.description; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.slide_infos.description IS 'What the pictures show.';


--
-- Name: COLUMN slide_infos.is_private; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.slide_infos.is_private IS 'It shows bank details or a list of names, so the text and description were not kept.';


--
-- Name: organization_memberships; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_memberships (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid NOT NULL,
    is_owner boolean DEFAULT false NOT NULL,
    is_billing_contact boolean DEFAULT false NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: sponsorship_applications_pending; Type: VIEW; Schema: app_private; Owner: -
--

CREATE VIEW app_private.sponsorship_applications_pending AS
 SELECT a.id,
    o.slug,
    o.name,
    a.weekly_attendance,
    a.about_church,
    a.intended_use,
    u.name AS applicant_name,
    app_public.users_primary_email(u.*) AS applicant_email,
    ( SELECT count(*) AS count
           FROM app_public.organization_memberships m
          WHERE (m.organization_id = o.id)) AS member_count,
    a.created_at
   FROM ((app_private.sponsorship_applications a
     JOIN app_public.organizations o ON ((o.id = a.organization_id)))
     LEFT JOIN app_public.users u ON ((u.id = a.user_id)))
  WHERE (a.status = 'pending'::text)
  ORDER BY a.created_at;


--
-- Name: sponsorships_overview; Type: VIEW; Schema: app_private; Owner: -
--

CREATE VIEW app_private.sponsorships_overview AS
 SELECT o.slug,
    o.name,
    s.started_at,
    s.review_at,
    s.ended_at,
    ((s.ended_at IS NULL) AND (s.review_at <= now())) AS review_due,
    ( SELECT count(*) AS count
           FROM app_public.organization_memberships m
          WHERE (m.organization_id = o.id)) AS member_count,
    s.note,
    s.organization_id,
    s.id
   FROM (app_private.organization_sponsorships s
     JOIN app_public.organizations o ON ((o.id = s.organization_id)))
  ORDER BY (s.ended_at IS NOT NULL), s.review_at;


--
-- Name: unregistered_email_password_resets; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.unregistered_email_password_resets (
    email public.citext NOT NULL,
    attempts integer DEFAULT 1 NOT NULL,
    latest_attempt timestamp with time zone NOT NULL
);


--
-- Name: TABLE unregistered_email_password_resets; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.unregistered_email_password_resets IS 'If someone tries to recover the password for an email that is not registered in our system, this table enables us to rate-limit outgoing emails to avoid spamming.';


--
-- Name: COLUMN unregistered_email_password_resets.attempts; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.unregistered_email_password_resets.attempts IS 'We store the number of attempts to help us detect accounts being attacked.';


--
-- Name: COLUMN unregistered_email_password_resets.latest_attempt; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.unregistered_email_password_resets.latest_attempt IS 'We store the time the last password reset was sent to this email to prevent the email getting flooded.';


--
-- Name: user_apps; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.user_apps (
    user_id uuid NOT NULL,
    app text NOT NULL,
    version text NOT NULL,
    first_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    last_seen_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT user_apps_app_check CHECK ((app = ANY (ARRAY['studio'::text, 'mobile'::text])))
);


--
-- Name: user_authentication_secrets; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.user_authentication_secrets (
    user_authentication_id uuid NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL
);


--
-- Name: user_email_secrets; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.user_email_secrets (
    user_email_id uuid NOT NULL,
    verification_token text,
    verification_email_sent_at timestamp with time zone,
    password_reset_email_sent_at timestamp with time zone
);


--
-- Name: TABLE user_email_secrets; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.user_email_secrets IS 'The contents of this table should never be visible to the user. Contains data mostly related to email verification and avoiding spamming users.';


--
-- Name: COLUMN user_email_secrets.password_reset_email_sent_at; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON COLUMN app_private.user_email_secrets.password_reset_email_sent_at IS 'We store the time the last password reset was sent to this email to prevent the email getting flooded.';


--
-- Name: user_lifecycle_emails; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.user_lifecycle_emails (
    user_id uuid NOT NULL,
    email_key text NOT NULL,
    sent_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE user_lifecycle_emails; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.user_lifecycle_emails IS 'Lifecycle emails (e.g. welcome) already sent to each user.';


--
-- Name: user_secrets; Type: TABLE; Schema: app_private; Owner: -
--

CREATE TABLE app_private.user_secrets (
    user_id uuid NOT NULL,
    password_hash text,
    last_login_at timestamp with time zone DEFAULT now() NOT NULL,
    failed_password_attempts integer DEFAULT 0 NOT NULL,
    first_failed_password_attempt timestamp with time zone,
    reset_password_token text,
    reset_password_token_generated timestamp with time zone,
    failed_reset_password_attempts integer DEFAULT 0 NOT NULL,
    first_failed_reset_password_attempt timestamp with time zone,
    delete_account_token text,
    delete_account_token_generated timestamp with time zone,
    password_reset_required boolean DEFAULT false NOT NULL,
    email_unsubscribe_token text DEFAULT encode(public.gen_random_bytes(18), 'hex'::text) NOT NULL
);


--
-- Name: TABLE user_secrets; Type: COMMENT; Schema: app_private; Owner: -
--

COMMENT ON TABLE app_private.user_secrets IS 'The contents of this table should never be visible to the user. Contains data mostly related to authentication.';


--
-- Name: capture_mixes; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.capture_mixes (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    take_id uuid NOT NULL,
    name text NOT NULL,
    mix jsonb NOT NULL,
    made_default_at timestamp with time zone,
    created_by uuid DEFAULT app_public.current_user_id(),
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT capture_mixes_mix_check CHECK ((jsonb_typeof(mix) = 'object'::text)),
    CONSTRAINT capture_mixes_name_check CHECK (((length(name) >= 1) AND (length(name) <= 200)))
);


--
-- Name: TABLE capture_mixes; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.capture_mixes IS '@cloudSync
@cloudSyncCopyLabel name
A saved way to hear a recording, shared with its organization.';


--
-- Name: COLUMN capture_mixes.mix; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_mixes.mix IS 'Versioned, with a section per kind of thing it sets: `audio` first.';


--
-- Name: COLUMN capture_mixes.made_default_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_mixes.made_default_at IS 'The recording opens with the mix made default most recently.';


--
-- Name: capture_track_versions; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.capture_track_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    project_id uuid NOT NULL,
    track_id uuid NOT NULL,
    media_id uuid NOT NULL,
    pieces_included integer NOT NULL,
    is_complete boolean NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    peaks_media_id uuid,
    opus_media_id uuid,
    peak_db real,
    CONSTRAINT capture_track_versions_pieces_included_check CHECK ((pieces_included >= 0))
);


--
-- Name: TABLE capture_track_versions; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.capture_track_versions IS '@cloudSync
@cloudSyncConflict cloudWins
@omit create,update,delete
A video joined from a track''s pieces.';


--
-- Name: COLUMN capture_track_versions.peak_db; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.capture_track_versions.peak_db IS '@omit
Loudest moment of an audio version in dBFS, never below -60. Null until its waveform is made.';


--
-- Name: client_plugin_versions; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.client_plugin_versions (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    client_plugin_id uuid NOT NULL,
    version text NOT NULL,
    manifest jsonb DEFAULT '{}'::jsonb NOT NULL,
    source jsonb DEFAULT '{}'::jsonb NOT NULL,
    build_status app_public.client_plugin_build_status DEFAULT 'pending'::app_public.client_plugin_build_status NOT NULL,
    build_log text DEFAULT ''::text NOT NULL,
    artifacts jsonb DEFAULT '[]'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE client_plugin_versions; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.client_plugin_versions IS 'An immutable, built version of a client plugin. Contains authored source and a manifest. Built artifacts are stored in object storage and listed in the artifacts column';


--
-- Name: client_plugins; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.client_plugins (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    owner_organization_id uuid NOT NULL,
    handle public.citext NOT NULL,
    title text NOT NULL,
    description text DEFAULT ''::text NOT NULL,
    latest_version_id uuid,
    visibility app_public.client_plugin_visibility DEFAULT 'private'::app_public.client_plugin_visibility NOT NULL,
    review_status app_public.client_plugin_review_status DEFAULT 'draft'::app_public.client_plugin_review_status NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE client_plugins; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.client_plugins IS 'A frontend-only plugin authored by an organization';


--
-- Name: cloud_connections; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.cloud_connections (
    id uuid DEFAULT public.uuid_generate_v7() NOT NULL,
    organization_id uuid NOT NULL,
    host text NOT NULL,
    session_cookie text NOT NULL,
    session_cookie_expiry timestamp with time zone NOT NULL,
    target_organization_slug text,
    sync_all boolean DEFAULT false,
    creator_user_id uuid,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    cloud_user_id uuid,
    cloud_user_name text,
    cloud_plan text,
    cloud_plan_checked_at timestamp with time zone
);


--
-- Name: COLUMN cloud_connections.cloud_plan; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.cloud_connections.cloud_plan IS '@omit create,update
The linked cloud organization''s plan, refreshed on every sync. Null when unknown.';


--
-- Name: COLUMN cloud_connections.cloud_plan_checked_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.cloud_connections.cloud_plan_checked_at IS '@omit create,update
When `cloud_plan` was last read from the cloud.';


--
-- Name: cloud_sync_runs; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.cloud_sync_runs (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    cloud_connection_id uuid NOT NULL,
    force_resync boolean DEFAULT false NOT NULL,
    status app_public.cloud_sync_run_status DEFAULT 'pending'::app_public.cloud_sync_run_status NOT NULL,
    total_projects integer DEFAULT 0 NOT NULL,
    projects_to_sync integer DEFAULT 0 NOT NULL,
    synced_projects integer DEFAULT 0 NOT NULL,
    failed_projects integer DEFAULT 0 NOT NULL,
    projects_to_delete integer DEFAULT 0 NOT NULL,
    deleted_projects integer DEFAULT 0 NOT NULL,
    added_projects integer DEFAULT 0 NOT NULL,
    updated_projects integer DEFAULT 0 NOT NULL,
    media_status app_public.cloud_sync_item_status DEFAULT 'pending'::app_public.cloud_sync_item_status NOT NULL,
    total_media integer DEFAULT 0 NOT NULL,
    synced_media integer DEFAULT 0 NOT NULL,
    total_bytes bigint DEFAULT 0 NOT NULL,
    downloaded_bytes bigint DEFAULT 0 NOT NULL,
    error text,
    started_at timestamp with time zone,
    completed_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    trigger app_public.cloud_sync_trigger,
    clock_offset_ms integer
);


--
-- Name: media_audio_metadata; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.media_audio_metadata (
    audio_media_id uuid NOT NULL,
    playback_media_id uuid,
    cover_media_id uuid,
    duration numeric(10,2),
    title text,
    artist text,
    album text,
    normalize_loudness boolean DEFAULT true NOT NULL,
    transcode_status app_public.video_transcode_status DEFAULT 'pending'::app_public.video_transcode_status NOT NULL,
    transcode_progress integer DEFAULT 0 NOT NULL
);


--
-- Name: media_dependencies; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.media_dependencies (
    parent_media_id uuid NOT NULL,
    child_media_id uuid NOT NULL
);


--
-- Name: media_image_metadata; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.media_image_metadata (
    image_media_id uuid NOT NULL,
    width integer NOT NULL,
    height integer NOT NULL
);


--
-- Name: media_image_sizes; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.media_image_sizes (
    image_media_id uuid NOT NULL,
    processed_media_id uuid NOT NULL,
    width integer NOT NULL,
    file_type text NOT NULL
);


--
-- Name: media_video_metadata; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.media_video_metadata (
    video_media_id uuid NOT NULL,
    hls_media_id uuid,
    thumbnail_media_id uuid,
    duration numeric(10,2),
    mp4_media_id uuid,
    transcode_status app_public.video_transcode_status DEFAULT 'pending'::app_public.video_transcode_status NOT NULL,
    transcode_progress integer DEFAULT 0 NOT NULL,
    transcode_current_resolution text,
    transcode_stage app_public.video_transcode_stage DEFAULT 'pending'::app_public.video_transcode_stage NOT NULL,
    transcode_stage_progress integer DEFAULT 0 NOT NULL,
    transcode_completed_resolutions jsonb DEFAULT '[]'::jsonb NOT NULL
);


--
-- Name: organization_active_devices; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_active_devices (
    organization_id uuid NOT NULL,
    iroh_endpoint_id text NOT NULL,
    iroh_ticket text NOT NULL,
    active_project_ids text[] DEFAULT '{}'::text[] NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    host_session_cookie text
);


--
-- Name: organization_client_plugins; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_client_plugins (
    organization_id uuid NOT NULL,
    client_plugin_id uuid NOT NULL,
    pinned_version_id uuid,
    enabled boolean DEFAULT true NOT NULL,
    installed_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE organization_client_plugins; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.organization_client_plugins IS 'Records that an organization has installed a client plugin, pinned to a specific version';


--
-- Name: organization_invitations; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_invitations (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    code text,
    user_id uuid,
    email public.citext,
    CONSTRAINT organization_invitations_check CHECK (((user_id IS NULL) <> (email IS NULL))),
    CONSTRAINT organization_invitations_check1 CHECK (((code IS NULL) = (email IS NULL)))
);


--
-- Name: organization_join_requests; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_join_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    organization_id uuid NOT NULL,
    user_id uuid
);


--
-- Name: organization_looks; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_looks (
    organization_id uuid NOT NULL,
    key text DEFAULT (gen_random_uuid())::text NOT NULL,
    look jsonb NOT NULL,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_looks_look_check CHECK ((jsonb_typeof(look) = 'object'::text))
);


--
-- Name: TABLE organization_looks; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.organization_looks IS 'An organization''s looks, copied into each project by the server.
@cloudSync
@cloudSyncCopyLabel look.name';


--
-- Name: COLUMN organization_looks.look; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organization_looks.look IS 'As in a project''s `state.looks`.';


--
-- Name: COLUMN organization_looks.deleted_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organization_looks.deleted_at IS 'Kept, so projects opened later drop their copy.';


--
-- Name: organization_outputs; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.organization_outputs (
    organization_id uuid NOT NULL,
    key text DEFAULT (gen_random_uuid())::text NOT NULL,
    output jsonb NOT NULL,
    deleted_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT organization_outputs_check CHECK (((deleted_at IS NULL) OR (key <> '1'::text))),
    CONSTRAINT organization_outputs_output_check CHECK ((jsonb_typeof(output) = 'object'::text))
);


--
-- Name: TABLE organization_outputs; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.organization_outputs IS 'An organization''s outputs, copied into each project by the server. Main is key `1`.
@cloudSync
@cloudSyncCopyLabel output.name';


--
-- Name: COLUMN organization_outputs.output; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organization_outputs.output IS 'As in a project''s `state.outputs`.';


--
-- Name: COLUMN organization_outputs.deleted_at; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.organization_outputs.deleted_at IS 'Kept, so projects opened later drop their copy.';


--
-- Name: project_medias; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.project_medias (
    project_id uuid NOT NULL,
    media_id uuid NOT NULL,
    plugin_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: project_tags; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.project_tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    project_id uuid NOT NULL,
    tag_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE project_tags; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.project_tags IS 'Many to many relation from project to tag';


--
-- Name: screen_active_controllers; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.screen_active_controllers (
    screen_id uuid NOT NULL,
    id uuid GENERATED ALWAYS AS (screen_id) STORED,
    screen_guest_session_id uuid NOT NULL,
    acquired_at timestamp with time zone DEFAULT now() NOT NULL,
    expires_at timestamp with time zone
);


--
-- Name: screen_control_requests; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.screen_control_requests (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    screen_id uuid NOT NULL,
    screen_guest_session_id uuid NOT NULL,
    request_type app_public.screen_control_request_type NOT NULL,
    status app_public.screen_control_request_status DEFAULT 'pending'::app_public.screen_control_request_status NOT NULL,
    note text,
    resolved_by_user_id uuid,
    resolved_at timestamp with time zone,
    created_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: screen_heartbeats; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.screen_heartbeats (
    screen_id uuid NOT NULL,
    id uuid GENERATED ALWAYS AS (screen_id) STORED,
    last_seen_by_guest_at timestamp with time zone,
    last_seen_by_admin_at timestamp with time zone
);


--
-- Name: tags; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.tags (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    name text NOT NULL,
    description text DEFAULT ''::text,
    background_color text DEFAULT ''::text,
    foreground_color text DEFAULT ''::text,
    variant text DEFAULT ''::text,
    organization_id uuid NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE tags; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.tags IS 'Tag data
@cloudSync';


--
-- Name: user_authentications; Type: TABLE; Schema: app_public; Owner: -
--

CREATE TABLE app_public.user_authentications (
    id uuid DEFAULT gen_random_uuid() NOT NULL,
    user_id uuid NOT NULL,
    service text NOT NULL,
    identifier text NOT NULL,
    details jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_at timestamp with time zone DEFAULT now() NOT NULL,
    updated_at timestamp with time zone DEFAULT now() NOT NULL
);


--
-- Name: TABLE user_authentications; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON TABLE app_public.user_authentications IS 'Contains information about the login providers this user has used, so that they may disconnect them should they wish.';


--
-- Name: COLUMN user_authentications.service; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.user_authentications.service IS 'The login service used, e.g. `twitter` or `github`.';


--
-- Name: COLUMN user_authentications.identifier; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.user_authentications.identifier IS 'A unique identifier for the user within the login service.';


--
-- Name: COLUMN user_authentications.details; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON COLUMN app_public.user_authentications.details IS 'Additional profile details extracted from this login method';


--
-- Name: ai_usage ai_usage_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.ai_usage
    ADD CONSTRAINT ai_usage_pkey PRIMARY KEY (id);


--
-- Name: capture_invites capture_invites_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_invites
    ADD CONSTRAINT capture_invites_pkey PRIMARY KEY (token_hash);


--
-- Name: capture_source_secrets capture_source_secrets_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_source_secrets
    ADD CONSTRAINT capture_source_secrets_pkey PRIMARY KEY (source_id);


--
-- Name: capture_track_pieces capture_track_pieces_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_track_pieces
    ADD CONSTRAINT capture_track_pieces_pkey PRIMARY KEY (track_id, seq);


--
-- Name: capture_track_uploads capture_track_uploads_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_track_uploads
    ADD CONSTRAINT capture_track_uploads_pkey PRIMARY KEY (track_id);


--
-- Name: capture_transcript_lines capture_transcript_lines_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_transcript_lines
    ADD CONSTRAINT capture_transcript_lines_pkey PRIMARY KEY (id);


--
-- Name: capture_voice_checks capture_voice_checks_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_voice_checks
    ADD CONSTRAINT capture_voice_checks_pkey PRIMARY KEY (track_id);


--
-- Name: capture_voice_levels capture_voice_levels_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_voice_levels
    ADD CONSTRAINT capture_voice_levels_pkey PRIMARY KEY (track_id);


--
-- Name: capture_voice_parts capture_voice_parts_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_voice_parts
    ADD CONSTRAINT capture_voice_parts_pkey PRIMARY KEY (track_id, start_ms);


--
-- Name: cloud_sync_presence cloud_sync_presence_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.cloud_sync_presence
    ADD CONSTRAINT cloud_sync_presence_pkey PRIMARY KEY (id);


--
-- Name: cloud_sync_rejections cloud_sync_rejections_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.cloud_sync_rejections
    ADD CONSTRAINT cloud_sync_rejections_pkey PRIMARY KEY (cloud_connection_id, entity, row_key);


--
-- Name: cloud_sync_rows cloud_sync_rows_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.cloud_sync_rows
    ADD CONSTRAINT cloud_sync_rows_pkey PRIMARY KEY (cloud_connection_id, entity, row_key);


--
-- Name: integration_intents integration_intents_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.integration_intents
    ADD CONSTRAINT integration_intents_pkey PRIMARY KEY (id);


--
-- Name: organization_billing organization_billing_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_billing
    ADD CONSTRAINT organization_billing_pkey PRIMARY KEY (organization_id);


--
-- Name: organization_billing organization_billing_stripe_customer_id_key; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_billing
    ADD CONSTRAINT organization_billing_stripe_customer_id_key UNIQUE (stripe_customer_id);


--
-- Name: organization_billing organization_billing_stripe_subscription_id_key; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_billing
    ADD CONSTRAINT organization_billing_stripe_subscription_id_key UNIQUE (stripe_subscription_id);


--
-- Name: organization_lifetime_purchases organization_lifetime_purchases_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_lifetime_purchases
    ADD CONSTRAINT organization_lifetime_purchases_pkey PRIMARY KEY (stripe_checkout_session_id);


--
-- Name: organization_sponsorships organization_sponsorships_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_sponsorships
    ADD CONSTRAINT organization_sponsorships_pkey PRIMARY KEY (id);


--
-- Name: past_session_checks past_session_checks_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.past_session_checks
    ADD CONSTRAINT past_session_checks_pkey PRIMARY KEY (project_id);


--
-- Name: past_session_guesses past_session_guesses_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.past_session_guesses
    ADD CONSTRAINT past_session_guesses_pkey PRIMARY KEY (id);


--
-- Name: past_session_guesses past_session_guesses_project_id_active_from_active_to_key; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.past_session_guesses
    ADD CONSTRAINT past_session_guesses_project_id_active_from_active_to_key UNIQUE (project_id, active_from, active_to);


--
-- Name: project_document_checkpoints project_document_checkpoints_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_document_checkpoints
    ADD CONSTRAINT project_document_checkpoints_pkey PRIMARY KEY (id);


--
-- Name: project_document_updates project_document_updates_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_document_updates
    ADD CONSTRAINT project_document_updates_pkey PRIMARY KEY (id);


--
-- Name: project_recording_sync project_recording_sync_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_recording_sync
    ADD CONSTRAINT project_recording_sync_pkey PRIMARY KEY (project_id);


--
-- Name: recording_medias recording_medias_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.recording_medias
    ADD CONSTRAINT recording_medias_pkey PRIMARY KEY (project_id, media_id);


--
-- Name: renderer_sessions renderer_sessions_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.renderer_sessions
    ADD CONSTRAINT renderer_sessions_pkey PRIMARY KEY (id);


--
-- Name: connect_pg_simple_sessions session_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.connect_pg_simple_sessions
    ADD CONSTRAINT session_pkey PRIMARY KEY (sid);


--
-- Name: sessions sessions_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.sessions
    ADD CONSTRAINT sessions_pkey PRIMARY KEY (uuid);


--
-- Name: slide_infos slide_infos_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.slide_infos
    ADD CONSTRAINT slide_infos_pkey PRIMARY KEY (media_id, page);


--
-- Name: sponsorship_applications sponsorship_applications_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.sponsorship_applications
    ADD CONSTRAINT sponsorship_applications_pkey PRIMARY KEY (id);


--
-- Name: unregistered_email_password_resets unregistered_email_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.unregistered_email_password_resets
    ADD CONSTRAINT unregistered_email_pkey PRIMARY KEY (email);


--
-- Name: user_apps user_apps_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_apps
    ADD CONSTRAINT user_apps_pkey PRIMARY KEY (user_id, app);


--
-- Name: user_authentication_secrets user_authentication_secrets_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_authentication_secrets
    ADD CONSTRAINT user_authentication_secrets_pkey PRIMARY KEY (user_authentication_id);


--
-- Name: user_email_secrets user_email_secrets_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_email_secrets
    ADD CONSTRAINT user_email_secrets_pkey PRIMARY KEY (user_email_id);


--
-- Name: user_lifecycle_emails user_lifecycle_emails_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_lifecycle_emails
    ADD CONSTRAINT user_lifecycle_emails_pkey PRIMARY KEY (user_id, email_key);


--
-- Name: user_secrets user_secrets_pkey; Type: CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_secrets
    ADD CONSTRAINT user_secrets_pkey PRIMARY KEY (user_id);


--
-- Name: capture_mixes capture_mixes_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_mixes
    ADD CONSTRAINT capture_mixes_pkey PRIMARY KEY (id);


--
-- Name: capture_sources capture_sources_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_sources
    ADD CONSTRAINT capture_sources_pkey PRIMARY KEY (id);


--
-- Name: capture_sources capture_sources_project_id_device_key_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_sources
    ADD CONSTRAINT capture_sources_project_id_device_key_key UNIQUE (project_id, device_key);


--
-- Name: CONSTRAINT capture_sources_project_id_device_key_key ON capture_sources; Type: COMMENT; Schema: app_public; Owner: -
--

COMMENT ON CONSTRAINT capture_sources_project_id_device_key_key ON app_public.capture_sources IS '@omit';


--
-- Name: capture_takes capture_takes_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_takes
    ADD CONSTRAINT capture_takes_pkey PRIMARY KEY (id);


--
-- Name: capture_track_versions capture_track_versions_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_pkey PRIMARY KEY (id);


--
-- Name: capture_tracks capture_tracks_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_tracks
    ADD CONSTRAINT capture_tracks_pkey PRIMARY KEY (id);


--
-- Name: categories categories_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.categories
    ADD CONSTRAINT categories_pkey PRIMARY KEY (id);


--
-- Name: client_plugin_drafts client_plugin_drafts_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugin_drafts
    ADD CONSTRAINT client_plugin_drafts_pkey PRIMARY KEY (client_plugin_id);


--
-- Name: client_plugin_versions client_plugin_versions_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugin_versions
    ADD CONSTRAINT client_plugin_versions_pkey PRIMARY KEY (id);


--
-- Name: client_plugins client_plugins_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugins
    ADD CONSTRAINT client_plugins_pkey PRIMARY KEY (id);


--
-- Name: cloud_connections cloud_connections_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.cloud_connections
    ADD CONSTRAINT cloud_connections_pkey PRIMARY KEY (id);


--
-- Name: cloud_sync_runs cloud_sync_runs_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.cloud_sync_runs
    ADD CONSTRAINT cloud_sync_runs_pkey PRIMARY KEY (id);


--
-- Name: media_audio_metadata media_audio_metadata_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_audio_metadata
    ADD CONSTRAINT media_audio_metadata_pkey PRIMARY KEY (audio_media_id);


--
-- Name: media_font_metadata media_font_metadata_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_font_metadata
    ADD CONSTRAINT media_font_metadata_pkey PRIMARY KEY (font_media_id);


--
-- Name: media_image_metadata media_image_metadata_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_image_metadata
    ADD CONSTRAINT media_image_metadata_pkey PRIMARY KEY (image_media_id);


--
-- Name: media_video_metadata media_video_metadata_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_video_metadata
    ADD CONSTRAINT media_video_metadata_pkey PRIMARY KEY (video_media_id);


--
-- Name: medias medias_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.medias
    ADD CONSTRAINT medias_pkey PRIMARY KEY (id);


--
-- Name: organization_client_plugins organization_client_plugins_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_client_plugins
    ADD CONSTRAINT organization_client_plugins_pkey PRIMARY KEY (organization_id, client_plugin_id);


--
-- Name: organization_invitations organization_invitations_organization_id_email_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_invitations
    ADD CONSTRAINT organization_invitations_organization_id_email_key UNIQUE (organization_id, email);


--
-- Name: organization_invitations organization_invitations_organization_id_user_id_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_invitations
    ADD CONSTRAINT organization_invitations_organization_id_user_id_key UNIQUE (organization_id, user_id);


--
-- Name: organization_invitations organization_invitations_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_invitations
    ADD CONSTRAINT organization_invitations_pkey PRIMARY KEY (id);


--
-- Name: organization_join_requests organization_join_requests_organization_id_user_id_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_join_requests
    ADD CONSTRAINT organization_join_requests_organization_id_user_id_key UNIQUE (organization_id, user_id);


--
-- Name: organization_join_requests organization_join_requests_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_join_requests
    ADD CONSTRAINT organization_join_requests_pkey PRIMARY KEY (id);


--
-- Name: organization_looks organization_looks_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_looks
    ADD CONSTRAINT organization_looks_pkey PRIMARY KEY (organization_id, key);


--
-- Name: organization_memberships organization_memberships_organization_id_user_id_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_memberships
    ADD CONSTRAINT organization_memberships_organization_id_user_id_key UNIQUE (organization_id, user_id);


--
-- Name: organization_memberships organization_memberships_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_memberships
    ADD CONSTRAINT organization_memberships_pkey PRIMARY KEY (id);


--
-- Name: organization_outputs organization_outputs_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_outputs
    ADD CONSTRAINT organization_outputs_pkey PRIMARY KEY (organization_id, key);


--
-- Name: organizations organizations_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organizations
    ADD CONSTRAINT organizations_pkey PRIMARY KEY (id);


--
-- Name: organizations organizations_slug_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organizations
    ADD CONSTRAINT organizations_slug_key UNIQUE (slug);


--
-- Name: project_tags project_tags_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.project_tags
    ADD CONSTRAINT project_tags_pkey PRIMARY KEY (id);


--
-- Name: projects projects_organization_id_slug_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.projects
    ADD CONSTRAINT projects_organization_id_slug_key UNIQUE (organization_id, slug);


--
-- Name: projects projects_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.projects
    ADD CONSTRAINT projects_pkey PRIMARY KEY (id);


--
-- Name: screen_active_controllers screen_active_controllers_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_active_controllers
    ADD CONSTRAINT screen_active_controllers_pkey PRIMARY KEY (screen_id);


--
-- Name: screen_control_requests screen_control_requests_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_control_requests
    ADD CONSTRAINT screen_control_requests_pkey PRIMARY KEY (id);


--
-- Name: screen_guest_sessions screen_guest_sessions_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guest_sessions
    ADD CONSTRAINT screen_guest_sessions_pkey PRIMARY KEY (id);


--
-- Name: screen_guests screen_guests_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guests
    ADD CONSTRAINT screen_guests_pkey PRIMARY KEY (id);


--
-- Name: screen_heartbeats screen_heartbeats_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_heartbeats
    ADD CONSTRAINT screen_heartbeats_pkey PRIMARY KEY (screen_id);


--
-- Name: screens screens_organization_id_slug_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screens
    ADD CONSTRAINT screens_organization_id_slug_key UNIQUE (organization_id, slug);


--
-- Name: screens screens_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screens
    ADD CONSTRAINT screens_pkey PRIMARY KEY (id);


--
-- Name: tags tags_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.tags
    ADD CONSTRAINT tags_pkey PRIMARY KEY (id);


--
-- Name: user_authentications uniq_user_authentications; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_authentications
    ADD CONSTRAINT uniq_user_authentications UNIQUE (service, identifier);


--
-- Name: user_authentications user_authentications_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_authentications
    ADD CONSTRAINT user_authentications_pkey PRIMARY KEY (id);


--
-- Name: user_email_preferences user_email_preferences_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_email_preferences
    ADD CONSTRAINT user_email_preferences_pkey PRIMARY KEY (user_id, category);


--
-- Name: user_emails user_emails_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_emails
    ADD CONSTRAINT user_emails_pkey PRIMARY KEY (id);


--
-- Name: user_emails user_emails_user_id_email_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_emails
    ADD CONSTRAINT user_emails_user_id_email_key UNIQUE (user_id, email);


--
-- Name: users users_pkey; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.users
    ADD CONSTRAINT users_pkey PRIMARY KEY (id);


--
-- Name: users users_username_key; Type: CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.users
    ADD CONSTRAINT users_username_key UNIQUE (username);


--
-- Name: ai_usage_created_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX ai_usage_created_at_idx ON app_private.ai_usage USING btree (created_at);


--
-- Name: ai_usage_organization_id_created_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX ai_usage_organization_id_created_at_idx ON app_private.ai_usage USING btree (organization_id, created_at);


--
-- Name: ai_usage_user_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX ai_usage_user_id_idx ON app_private.ai_usage USING btree (user_id);


--
-- Name: capture_invites_created_by_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX capture_invites_created_by_idx ON app_private.capture_invites USING btree (created_by);


--
-- Name: capture_invites_expires_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX capture_invites_expires_at_idx ON app_private.capture_invites USING btree (expires_at);


--
-- Name: capture_invites_organization_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX capture_invites_organization_id_idx ON app_private.capture_invites USING btree (organization_id);


--
-- Name: capture_invites_project_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX capture_invites_project_id_idx ON app_private.capture_invites USING btree (project_id);


--
-- Name: capture_transcript_lines_track_id_start_ms_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX capture_transcript_lines_track_id_start_ms_idx ON app_private.capture_transcript_lines USING btree (track_id, start_ms);


--
-- Name: cloud_sync_presence_organization_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX cloud_sync_presence_organization_id_idx ON app_private.cloud_sync_presence USING btree (organization_id);


--
-- Name: integration_intents_expires_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX integration_intents_expires_at_idx ON app_private.integration_intents USING btree (expires_at);


--
-- Name: integration_intents_organization_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX integration_intents_organization_id_idx ON app_private.integration_intents USING btree (organization_id);


--
-- Name: integration_intents_user_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX integration_intents_user_id_idx ON app_private.integration_intents USING btree (user_id);


--
-- Name: organization_lifetime_purchases_organization_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX organization_lifetime_purchases_organization_id_idx ON app_private.organization_lifetime_purchases USING btree (organization_id);


--
-- Name: organization_sponsorships_one_active_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE UNIQUE INDEX organization_sponsorships_one_active_idx ON app_private.organization_sponsorships USING btree (organization_id) WHERE (ended_at IS NULL);


--
-- Name: project_document_checkpoints_project_id; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_checkpoints_project_id ON app_private.project_document_checkpoints USING btree (project_id, id);


--
-- Name: project_document_checkpoints_project_id_created_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_checkpoints_project_id_created_at_idx ON app_private.project_document_checkpoints USING btree (project_id, created_at);


--
-- Name: project_document_checkpoints_project_uid; Type: INDEX; Schema: app_private; Owner: -
--

CREATE UNIQUE INDEX project_document_checkpoints_project_uid ON app_private.project_document_checkpoints USING btree (project_id, uid);


--
-- Name: project_document_updates_author_screen_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_updates_author_screen_id_idx ON app_private.project_document_updates USING btree (author_screen_id);


--
-- Name: project_document_updates_author_user_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_updates_author_user_id_idx ON app_private.project_document_updates USING btree (author_user_id);


--
-- Name: project_document_updates_project_id; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_updates_project_id ON app_private.project_document_updates USING btree (project_id, id);


--
-- Name: project_document_updates_project_id_created_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_updates_project_id_created_at_idx ON app_private.project_document_updates USING btree (project_id, created_at);


--
-- Name: project_document_updates_project_id_origin_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX project_document_updates_project_id_origin_id_idx ON app_private.project_document_updates USING btree (project_id, origin, id);


--
-- Name: project_document_updates_project_uid; Type: INDEX; Schema: app_private; Owner: -
--

CREATE UNIQUE INDEX project_document_updates_project_uid ON app_private.project_document_updates USING btree (project_id, uid);


--
-- Name: recording_medias_media_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX recording_medias_media_id_idx ON app_private.recording_medias USING btree (media_id);


--
-- Name: renderer_sessions_open_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX renderer_sessions_open_idx ON app_private.renderer_sessions USING btree (last_seen_at) WHERE (ended_at IS NULL);


--
-- Name: renderer_sessions_organization_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX renderer_sessions_organization_id_idx ON app_private.renderer_sessions USING btree (organization_id);


--
-- Name: renderer_sessions_organization_id_started_at_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX renderer_sessions_organization_id_started_at_idx ON app_private.renderer_sessions USING btree (organization_id, started_at DESC);


--
-- Name: renderer_sessions_project_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX renderer_sessions_project_id_idx ON app_private.renderer_sessions USING btree (project_id);


--
-- Name: renderer_sessions_screen_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX renderer_sessions_screen_id_idx ON app_private.renderer_sessions USING btree (screen_id);


--
-- Name: renderer_sessions_user_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX renderer_sessions_user_id_idx ON app_private.renderer_sessions USING btree (user_id);


--
-- Name: sessions_user_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX sessions_user_id_idx ON app_private.sessions USING btree (user_id);


--
-- Name: sponsorship_applications_one_pending_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE UNIQUE INDEX sponsorship_applications_one_pending_idx ON app_private.sponsorship_applications USING btree (organization_id) WHERE (status = 'pending'::text);


--
-- Name: sponsorship_applications_organization_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX sponsorship_applications_organization_id_idx ON app_private.sponsorship_applications USING btree (organization_id);


--
-- Name: sponsorship_applications_user_id_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE INDEX sponsorship_applications_user_id_idx ON app_private.sponsorship_applications USING btree (user_id);


--
-- Name: user_secrets_email_unsubscribe_token_idx; Type: INDEX; Schema: app_private; Owner: -
--

CREATE UNIQUE INDEX user_secrets_email_unsubscribe_token_idx ON app_private.user_secrets USING btree (email_unsubscribe_token);


--
-- Name: capture_mixes_created_by_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_mixes_created_by_idx ON app_public.capture_mixes USING btree (created_by);


--
-- Name: capture_mixes_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_mixes_organization_id_idx ON app_public.capture_mixes USING btree (organization_id);


--
-- Name: capture_mixes_take_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_mixes_take_id_idx ON app_public.capture_mixes USING btree (take_id);


--
-- Name: capture_sources_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_sources_organization_id_idx ON app_public.capture_sources USING btree (organization_id);


--
-- Name: capture_takes_cancelled_by_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_cancelled_by_idx ON app_public.capture_takes USING btree (cancelled_by);


--
-- Name: capture_takes_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_organization_id_idx ON app_public.capture_takes USING btree (organization_id);


--
-- Name: capture_takes_project_id_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_project_id_created_at_idx ON app_public.capture_takes USING btree (project_id, created_at DESC) WHERE is_planned;


--
-- Name: capture_takes_project_id_started_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_project_id_started_at_idx ON app_public.capture_takes USING btree (project_id, started_at DESC);


--
-- Name: capture_takes_started_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_started_at_idx ON app_public.capture_takes USING btree (started_at);


--
-- Name: capture_takes_started_by_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_started_by_idx ON app_public.capture_takes USING btree (started_by);


--
-- Name: capture_takes_stopped_by_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_takes_stopped_by_idx ON app_public.capture_takes USING btree (stopped_by);


--
-- Name: capture_track_versions_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_track_versions_media_id_idx ON app_public.capture_track_versions USING btree (media_id);


--
-- Name: capture_track_versions_opus_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_track_versions_opus_media_id_idx ON app_public.capture_track_versions USING btree (opus_media_id);


--
-- Name: capture_track_versions_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_track_versions_organization_id_idx ON app_public.capture_track_versions USING btree (organization_id);


--
-- Name: capture_track_versions_peaks_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_track_versions_peaks_media_id_idx ON app_public.capture_track_versions USING btree (peaks_media_id);


--
-- Name: capture_track_versions_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_track_versions_project_id_idx ON app_public.capture_track_versions USING btree (project_id);


--
-- Name: capture_track_versions_track_id_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_track_versions_track_id_created_at_idx ON app_public.capture_track_versions USING btree (track_id, created_at DESC);


--
-- Name: capture_tracks_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_tracks_organization_id_idx ON app_public.capture_tracks USING btree (organization_id);


--
-- Name: capture_tracks_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_tracks_project_id_idx ON app_public.capture_tracks USING btree (project_id);


--
-- Name: capture_tracks_source_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_tracks_source_id_idx ON app_public.capture_tracks USING btree (source_id);


--
-- Name: capture_tracks_take_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX capture_tracks_take_id_idx ON app_public.capture_tracks USING btree (take_id);


--
-- Name: categories_name_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX categories_name_organization_id_idx ON app_public.categories USING btree (name, organization_id);


--
-- Name: categories_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX categories_organization_id_idx ON app_public.categories USING btree (organization_id);


--
-- Name: categories_sort_order_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX categories_sort_order_idx ON app_public.categories USING btree (sort_order);


--
-- Name: categories_template_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX categories_template_project_id_idx ON app_public.categories USING btree (template_project_id);


--
-- Name: client_plugin_versions_client_plugin_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX client_plugin_versions_client_plugin_id_idx ON app_public.client_plugin_versions USING btree (client_plugin_id);


--
-- Name: client_plugin_versions_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX client_plugin_versions_created_at_idx ON app_public.client_plugin_versions USING btree (created_at);


--
-- Name: client_plugin_versions_plugin_version_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX client_plugin_versions_plugin_version_idx ON app_public.client_plugin_versions USING btree (client_plugin_id, version);


--
-- Name: client_plugins_latest_version_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX client_plugins_latest_version_id_idx ON app_public.client_plugins USING btree (latest_version_id);


--
-- Name: client_plugins_owner_handle_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX client_plugins_owner_handle_idx ON app_public.client_plugins USING btree (owner_organization_id, handle);


--
-- Name: client_plugins_owner_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX client_plugins_owner_organization_id_idx ON app_public.client_plugins USING btree (owner_organization_id);


--
-- Name: client_plugins_public_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX client_plugins_public_idx ON app_public.client_plugins USING btree (visibility, review_status);


--
-- Name: cloud_connections_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX cloud_connections_created_at_idx ON app_public.cloud_connections USING btree (created_at);


--
-- Name: cloud_connections_creator_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX cloud_connections_creator_user_id_idx ON app_public.cloud_connections USING btree (creator_user_id);


--
-- Name: cloud_connections_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX cloud_connections_organization_id_idx ON app_public.cloud_connections USING btree (organization_id);


--
-- Name: cloud_sync_runs_cloud_connection_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX cloud_sync_runs_cloud_connection_id_idx ON app_public.cloud_sync_runs USING btree (cloud_connection_id);


--
-- Name: cloud_sync_runs_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX cloud_sync_runs_created_at_idx ON app_public.cloud_sync_runs USING btree (created_at);


--
-- Name: cloud_sync_runs_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX cloud_sync_runs_organization_id_idx ON app_public.cloud_sync_runs USING btree (organization_id);


--
-- Name: idx_user_emails_primary; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX idx_user_emails_primary ON app_public.user_emails USING btree (is_primary, user_id);


--
-- Name: idx_user_emails_user; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX idx_user_emails_user ON app_public.user_emails USING btree (user_id);


--
-- Name: media_audio_metadata_cover_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_audio_metadata_cover_media_id_idx ON app_public.media_audio_metadata USING btree (cover_media_id);


--
-- Name: media_audio_metadata_playback_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_audio_metadata_playback_media_id_idx ON app_public.media_audio_metadata USING btree (playback_media_id);


--
-- Name: media_dependencies_child_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_dependencies_child_media_id_idx ON app_public.media_dependencies USING btree (child_media_id);


--
-- Name: media_dependencies_parent_media_id_child_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX media_dependencies_parent_media_id_child_media_id_idx ON app_public.media_dependencies USING btree (parent_media_id, child_media_id);


--
-- Name: media_dependencies_parent_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_dependencies_parent_media_id_idx ON app_public.media_dependencies USING btree (parent_media_id);


--
-- Name: media_image_sizes_image_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_image_sizes_image_media_id_idx ON app_public.media_image_sizes USING btree (image_media_id);


--
-- Name: media_image_sizes_image_media_id_width_file_type_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX media_image_sizes_image_media_id_width_file_type_idx ON app_public.media_image_sizes USING btree (image_media_id, width, file_type);


--
-- Name: media_image_sizes_processed_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_image_sizes_processed_media_id_idx ON app_public.media_image_sizes USING btree (processed_media_id);


--
-- Name: media_video_metadata_hls_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_video_metadata_hls_media_id_idx ON app_public.media_video_metadata USING btree (hls_media_id);


--
-- Name: media_video_metadata_mp4_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_video_metadata_mp4_media_id_idx ON app_public.media_video_metadata USING btree (mp4_media_id);


--
-- Name: media_video_metadata_thumbnail_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX media_video_metadata_thumbnail_media_id_idx ON app_public.media_video_metadata USING btree (thumbnail_media_id);


--
-- Name: medias_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX medias_created_at_idx ON app_public.medias USING btree (created_at);


--
-- Name: medias_creator_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX medias_creator_user_id_idx ON app_public.medias USING btree (creator_user_id);


--
-- Name: medias_is_user_uploaded_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX medias_is_user_uploaded_idx ON app_public.medias USING btree (is_user_uploaded);


--
-- Name: medias_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX medias_organization_id_idx ON app_public.medias USING btree (organization_id);


--
-- Name: medias_tags_gin_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX medias_tags_gin_idx ON app_public.medias USING gin (tags);


--
-- Name: organization_active_devices_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_active_devices_organization_id_idx ON app_public.organization_active_devices USING btree (organization_id);


--
-- Name: organization_active_devices_organization_id_iroh_endpoint_i_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX organization_active_devices_organization_id_iroh_endpoint_i_idx ON app_public.organization_active_devices USING btree (organization_id, iroh_endpoint_id);


--
-- Name: organization_active_devices_updated_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_active_devices_updated_at_idx ON app_public.organization_active_devices USING btree (updated_at);


--
-- Name: organization_client_plugins_client_plugin_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_client_plugins_client_plugin_id_idx ON app_public.organization_client_plugins USING btree (client_plugin_id);


--
-- Name: organization_client_plugins_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_client_plugins_organization_id_idx ON app_public.organization_client_plugins USING btree (organization_id);


--
-- Name: organization_client_plugins_pinned_version_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_client_plugins_pinned_version_id_idx ON app_public.organization_client_plugins USING btree (pinned_version_id);


--
-- Name: organization_invitations_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_invitations_user_id_idx ON app_public.organization_invitations USING btree (user_id);


--
-- Name: organization_join_requests_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_join_requests_organization_id_idx ON app_public.organization_join_requests USING btree (organization_id);


--
-- Name: organization_join_requests_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_join_requests_user_id_idx ON app_public.organization_join_requests USING btree (user_id);


--
-- Name: organization_memberships_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organization_memberships_user_id_idx ON app_public.organization_memberships USING btree (user_id);


--
-- Name: organizations_is_public_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX organizations_is_public_idx ON app_public.organizations USING btree (is_public);


--
-- Name: project_medias_media_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX project_medias_media_id_idx ON app_public.project_medias USING btree (media_id);


--
-- Name: project_medias_plugin_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX project_medias_plugin_id_idx ON app_public.project_medias USING btree (plugin_id);


--
-- Name: project_medias_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX project_medias_project_id_idx ON app_public.project_medias USING btree (project_id);


--
-- Name: project_medias_project_id_media_id_plugin_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX project_medias_project_id_media_id_plugin_id_idx ON app_public.project_medias USING btree (project_id, media_id, plugin_id);


--
-- Name: project_tags_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX project_tags_project_id_idx ON app_public.project_tags USING btree (project_id);


--
-- Name: project_tags_project_id_tag_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX project_tags_project_id_tag_id_idx ON app_public.project_tags USING btree (project_id, tag_id);


--
-- Name: project_tags_tag_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX project_tags_tag_id_idx ON app_public.project_tags USING btree (tag_id);


--
-- Name: projects_category_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_category_id_idx ON app_public.projects USING btree (category_id);


--
-- Name: projects_cloud_connection_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_cloud_connection_id_idx ON app_public.projects USING btree (cloud_connection_id);


--
-- Name: projects_creator_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_creator_user_id_idx ON app_public.projects USING btree (creator_user_id);


--
-- Name: projects_is_public_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_is_public_idx ON app_public.projects USING btree (is_public);


--
-- Name: projects_is_temporary_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_is_temporary_idx ON app_public.projects USING btree (is_temporary);


--
-- Name: projects_organization_id_cloud_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX projects_organization_id_cloud_project_id_idx ON app_public.projects USING btree (organization_id, cloud_project_id);


--
-- Name: projects_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_organization_id_idx ON app_public.projects USING btree (organization_id);


--
-- Name: projects_slug_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_slug_idx ON app_public.projects USING btree (slug);


--
-- Name: projects_target_date_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_target_date_idx ON app_public.projects USING btree (target_date);


--
-- Name: projects_updated_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX projects_updated_at_idx ON app_public.projects USING btree (updated_at);


--
-- Name: screen_active_controllers_screen_guest_session_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_active_controllers_screen_guest_session_id_idx ON app_public.screen_active_controllers USING btree (screen_guest_session_id);


--
-- Name: screen_control_requests_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_control_requests_created_at_idx ON app_public.screen_control_requests USING btree (created_at);


--
-- Name: screen_control_requests_one_pending_per_session; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX screen_control_requests_one_pending_per_session ON app_public.screen_control_requests USING btree (screen_id, screen_guest_session_id) WHERE (status = 'pending'::app_public.screen_control_request_status);


--
-- Name: screen_control_requests_resolved_by_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_control_requests_resolved_by_user_id_idx ON app_public.screen_control_requests USING btree (resolved_by_user_id);


--
-- Name: screen_control_requests_screen_guest_session_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_control_requests_screen_guest_session_id_idx ON app_public.screen_control_requests USING btree (screen_guest_session_id);


--
-- Name: screen_control_requests_screen_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_control_requests_screen_id_idx ON app_public.screen_control_requests USING btree (screen_id);


--
-- Name: screen_control_requests_status_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_control_requests_status_idx ON app_public.screen_control_requests USING btree (status);


--
-- Name: screen_guest_sessions_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guest_sessions_organization_id_idx ON app_public.screen_guest_sessions USING btree (organization_id);


--
-- Name: screen_guest_sessions_screen_guest_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guest_sessions_screen_guest_id_idx ON app_public.screen_guest_sessions USING btree (screen_guest_id);


--
-- Name: screen_guest_sessions_screen_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guest_sessions_screen_id_idx ON app_public.screen_guest_sessions USING btree (screen_id);


--
-- Name: screen_guest_sessions_screen_id_screen_guest_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX screen_guest_sessions_screen_id_screen_guest_id_idx ON app_public.screen_guest_sessions USING btree (screen_id, screen_guest_id) WHERE (screen_guest_id IS NOT NULL);


--
-- Name: screen_guests_created_at_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guests_created_at_idx ON app_public.screen_guests USING btree (created_at);


--
-- Name: screen_guests_created_by_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guests_created_by_idx ON app_public.screen_guests USING btree (created_by);


--
-- Name: screen_guests_display_name_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guests_display_name_idx ON app_public.screen_guests USING btree (display_name);


--
-- Name: screen_guests_org_email_uniq_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX screen_guests_org_email_uniq_idx ON app_public.screen_guests USING btree (organization_id, lower(email)) WHERE (email IS NOT NULL);


--
-- Name: screen_guests_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screen_guests_organization_id_idx ON app_public.screen_guests USING btree (organization_id);


--
-- Name: screens_code_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX screens_code_idx ON app_public.screens USING btree (code);


--
-- Name: screens_current_project_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screens_current_project_id_idx ON app_public.screens USING btree (current_project_id);


--
-- Name: screens_name_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screens_name_idx ON app_public.screens USING btree (name);


--
-- Name: screens_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screens_organization_id_idx ON app_public.screens USING btree (organization_id);


--
-- Name: screens_slug_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX screens_slug_idx ON app_public.screens USING btree (slug);


--
-- Name: tags_name_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX tags_name_organization_id_idx ON app_public.tags USING btree (name, organization_id);


--
-- Name: tags_organization_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX tags_organization_id_idx ON app_public.tags USING btree (organization_id);


--
-- Name: uniq_user_emails_primary_email; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX uniq_user_emails_primary_email ON app_public.user_emails USING btree (user_id) WHERE (is_primary IS TRUE);


--
-- Name: uniq_user_emails_verified_email; Type: INDEX; Schema: app_public; Owner: -
--

CREATE UNIQUE INDEX uniq_user_emails_verified_email ON app_public.user_emails USING btree (email) WHERE (is_verified IS TRUE);


--
-- Name: user_authentications_user_id_idx; Type: INDEX; Schema: app_public; Owner: -
--

CREATE INDEX user_authentications_user_id_idx ON app_public.user_authentications USING btree (user_id);


--
-- Name: project_document_checkpoints _010_id_in_commit_order; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _010_id_in_commit_order BEFORE INSERT ON app_private.project_document_checkpoints FOR EACH ROW EXECUTE FUNCTION app_private.tg__recording_id_in_commit_order();


--
-- Name: project_document_updates _010_id_in_commit_order; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _010_id_in_commit_order BEFORE INSERT ON app_private.project_document_updates FOR EACH ROW EXECUTE FUNCTION app_private.tg__recording_id_in_commit_order();


--
-- Name: organization_billing _100_timestamps; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_private.organization_billing FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: user_secrets _200_clear_password_reset_required; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _200_clear_password_reset_required BEFORE UPDATE ON app_private.user_secrets FOR EACH ROW EXECUTE FUNCTION app_private.tg_user_secrets__clear_password_reset_required();


--
-- Name: sponsorship_applications _500_notify; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _500_notify AFTER INSERT ON app_private.sponsorship_applications FOR EACH ROW EXECUTE FUNCTION app_private.tg__add_job('sponsorship_applications__notify');


--
-- Name: sponsorship_applications _500_send_approved; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _500_send_approved AFTER UPDATE OF status ON app_private.sponsorship_applications FOR EACH ROW WHEN (((old.status IS DISTINCT FROM 'approved'::text) AND (new.status = 'approved'::text))) EXECUTE FUNCTION app_private.tg__add_job('sponsorship_applications__send_approved');


--
-- Name: project_document_checkpoints _900_claim_media; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _900_claim_media AFTER INSERT ON app_private.project_document_checkpoints REFERENCING NEW TABLE AS inserted FOR EACH STATEMENT EXECUTE FUNCTION app_private.tg_project_document_checkpoints__claim_media();


--
-- Name: project_document_updates _900_claim_media; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _900_claim_media AFTER INSERT ON app_private.project_document_updates REFERENCING NEW TABLE AS inserted FOR EACH STATEMENT EXECUTE FUNCTION app_private.tg_project_document_updates__claim_media();


--
-- Name: recording_medias _900_release; Type: TRIGGER; Schema: app_private; Owner: -
--

CREATE TRIGGER _900_release AFTER DELETE ON app_private.recording_medias FOR EACH ROW EXECUTE FUNCTION app_private.tg_recording_medias__release();


--
-- Name: capture_mixes _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.capture_mixes FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: capture_sources _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.capture_sources FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: capture_takes _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.capture_takes FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: capture_track_versions _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.capture_track_versions FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: capture_tracks _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.capture_tracks FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: categories _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.categories FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: client_plugin_drafts _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.client_plugin_drafts FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: client_plugins _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.client_plugins FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: cloud_connections _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.cloud_connections FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: cloud_sync_runs _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.cloud_sync_runs FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: medias _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.medias FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: organization_looks _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.organization_looks FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: organization_outputs _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.organization_outputs FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: project_tags _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.project_tags FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: projects _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.projects FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: screen_guests _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.screen_guests FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: screens _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.screens FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: tags _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.tags FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: user_authentications _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.user_authentications FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: user_email_preferences _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.user_email_preferences FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: user_emails _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.user_emails FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: users _100_timestamps; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _100_timestamps BEFORE INSERT OR UPDATE ON app_public.users FOR EACH ROW EXECUTE FUNCTION app_private.tg__timestamps();


--
-- Name: categories _150_default_sort_order; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _150_default_sort_order BEFORE INSERT ON app_public.categories FOR EACH ROW EXECUTE FUNCTION app_private.tg_categories__default_sort_order();


--
-- Name: screens _150_set_screen_code; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _150_set_screen_code BEFORE INSERT OR UPDATE OF code ON app_public.screens FOR EACH ROW EXECUTE FUNCTION app_private.tg_screens__set_code();


--
-- Name: organizations _200_create_default_category; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_create_default_category AFTER INSERT ON app_public.organizations FOR EACH ROW EXECUTE FUNCTION app_private.tg_organizations__create_default_category();


--
-- Name: screens _200_enforce_screen_limit; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_enforce_screen_limit BEFORE INSERT ON app_public.screens FOR EACH ROW EXECUTE FUNCTION app_private.tg_screens__enforce_limit();


--
-- Name: user_emails _200_forbid_existing_email; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_forbid_existing_email BEFORE INSERT ON app_public.user_emails FOR EACH ROW EXECUTE FUNCTION app_public.tg_user_emails__forbid_if_verified();


--
-- Name: projects _200_forbid_if_category_is_not_same_org; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_forbid_if_category_is_not_same_org BEFORE INSERT OR UPDATE ON app_public.projects FOR EACH ROW EXECUTE FUNCTION app_private.tg_projects__forbid_if_category_is_not_same_org();


--
-- Name: media_dependencies _200_forbid_if_medias_within_different_org; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_forbid_if_medias_within_different_org BEFORE INSERT OR UPDATE ON app_public.media_dependencies FOR EACH ROW EXECUTE FUNCTION app_private.tg_media_dependencies__forbid_if_medias_within_different_org();


--
-- Name: project_tags _200_forbid_if_project_and_tag_within_different_org; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_forbid_if_project_and_tag_within_different_org BEFORE INSERT OR UPDATE ON app_public.project_tags FOR EACH ROW EXECUTE FUNCTION app_private.tg_project_tags__forbid_if_project_and_tag_within_different_org();


--
-- Name: categories _200_forbid_template_from_other_org; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_forbid_template_from_other_org BEFORE INSERT OR UPDATE OF template_project_id, organization_id ON app_public.categories FOR EACH ROW EXECUTE FUNCTION app_private.tg_categories__forbid_template_from_other_org();


--
-- Name: organizations _200_time_zone; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _200_time_zone BEFORE INSERT OR UPDATE OF time_zone ON app_public.organizations FOR EACH ROW WHEN ((new.time_zone IS NOT NULL)) EXECUTE FUNCTION app_private.tg_organizations__time_zone();


--
-- Name: categories _250_reset_auto_created_through; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _250_reset_auto_created_through BEFORE UPDATE OF recurrence, recurrence_anchor ON app_public.categories FOR EACH ROW WHEN (((old.recurrence IS DISTINCT FROM new.recurrence) OR (old.recurrence_anchor IS DISTINCT FROM new.recurrence_anchor))) EXECUTE FUNCTION app_private.tg_categories__reset_auto_created_through();


--
-- Name: client_plugin_versions _300_autoinstall_for_owner; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _300_autoinstall_for_owner AFTER UPDATE OF build_status ON app_public.client_plugin_versions FOR EACH ROW WHEN (((new.build_status = 'built'::app_public.client_plugin_build_status) AND (old.build_status IS DISTINCT FROM 'built'::app_public.client_plugin_build_status))) EXECUTE FUNCTION app_private.tg_client_plugin_versions__autoinstall_for_owner();


--
-- Name: categories _300_single_default; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _300_single_default AFTER INSERT OR UPDATE OF is_default ON app_public.categories FOR EACH ROW WHEN (new.is_default) EXECUTE FUNCTION app_private.tg_categories__single_default();


--
-- Name: project_tags _300_update_project_updated_at; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _300_update_project_updated_at AFTER INSERT OR DELETE OR UPDATE ON app_public.project_tags FOR EACH ROW EXECUTE FUNCTION app_private.tg_tasks__update_project_updated_at();


--
-- Name: user_emails _500_audit_added; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_audit_added AFTER INSERT ON app_public.user_emails FOR EACH ROW EXECUTE FUNCTION app_private.tg__add_audit_job('added_email', 'user_id', 'id', 'email');


--
-- Name: user_authentications _500_audit_removed; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_audit_removed AFTER DELETE ON app_public.user_authentications FOR EACH ROW EXECUTE FUNCTION app_private.tg__add_audit_job('unlinked_account', 'user_id', 'service', 'identifier');


--
-- Name: user_emails _500_audit_removed; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_audit_removed AFTER DELETE ON app_public.user_emails FOR EACH ROW EXECUTE FUNCTION app_private.tg__add_audit_job('removed_email', 'user_id', 'id', 'email');


--
-- Name: screens _500_delete_temp_project_on_screen_delete; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_delete_temp_project_on_screen_delete AFTER DELETE ON app_public.screens FOR EACH ROW WHEN ((old.current_project_id IS NOT NULL)) EXECUTE FUNCTION app_private.tg__delete_temp_project_on_unassign();


--
-- Name: screens _500_delete_temp_project_on_unassign; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_delete_temp_project_on_unassign AFTER UPDATE OF current_project_id ON app_public.screens FOR EACH ROW WHEN ((old.current_project_id IS DISTINCT FROM new.current_project_id)) EXECUTE FUNCTION app_private.tg__delete_temp_project_on_unassign();


--
-- Name: users _500_deletion_organization_checks_and_actions; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_deletion_organization_checks_and_actions BEFORE DELETE ON app_public.users FOR EACH ROW WHEN ((app_public.current_user_id() IS NOT NULL)) EXECUTE FUNCTION app_public.tg_users__deletion_organization_checks_and_actions();


--
-- Name: capture_sources _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.capture_sources FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('captureUpdate', 'graphql:capture:$1', 'project_id');


--
-- Name: capture_takes _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.capture_takes FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('captureUpdate', 'graphql:capture:$1', 'project_id');


--
-- Name: capture_track_versions _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.capture_track_versions FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('captureUpdate', 'graphql:capture:$1', 'project_id');


--
-- Name: capture_tracks _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.capture_tracks FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('captureUpdate', 'graphql:capture:$1', 'project_id');


--
-- Name: cloud_connections _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.cloud_connections FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('cloudConnectionUpdate', 'graphql:cloud_connections');


--
-- Name: screen_active_controllers _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.screen_active_controllers FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('screenActiveControllerUpdate', 'graphql:scr_ctl:$1', 'screen_id');


--
-- Name: screen_heartbeats _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR UPDATE ON app_public.screen_heartbeats FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('screenHeartbeatUpdate', 'graphql:scr_hb:$1', 'screen_id');


--
-- Name: screens _500_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.screens FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('screenUpdate', 'graphql:screens:$1', 'id');


--
-- Name: screen_guest_sessions _500_gql_notify_last_seen; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_notify_last_seen AFTER UPDATE OF last_seen_at ON app_public.screen_guest_sessions FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('screenActiveControllerUpdate', 'graphql:scr_ctl:$1', 'screen_id');


--
-- Name: users _500_gql_update; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_gql_update AFTER UPDATE ON app_public.users FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('userChanged', 'graphql:user:$1', 'id');


--
-- Name: user_emails _500_insert_secrets; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_insert_secrets AFTER INSERT ON app_public.user_emails FOR EACH ROW EXECUTE FUNCTION app_private.tg_user_email_secrets__insert_with_user_email();


--
-- Name: users _500_insert_secrets; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_insert_secrets AFTER INSERT ON app_public.users FOR EACH ROW EXECUTE FUNCTION app_private.tg_user_secrets__insert_with_user();


--
-- Name: projects _500_keep_deleted; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_keep_deleted BEFORE DELETE ON app_public.projects FOR EACH ROW EXECUTE FUNCTION app_private.tg_projects__keep_deleted();


--
-- Name: user_emails _500_prevent_delete_last; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_prevent_delete_last AFTER DELETE ON app_public.user_emails REFERENCING OLD TABLE AS deleted FOR EACH STATEMENT EXECUTE FUNCTION app_public.tg_user_emails__prevent_delete_last_email();


--
-- Name: organization_invitations _500_send_email; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_send_email AFTER INSERT ON app_public.organization_invitations FOR EACH ROW EXECUTE FUNCTION app_private.tg__add_job('organization_invitations__send_invite');


--
-- Name: organization_join_requests _500_send_email; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_send_email AFTER INSERT ON app_public.organization_join_requests FOR EACH ROW EXECUTE FUNCTION app_private.tg__add_job('organization_join_requests__send_request');


--
-- Name: capture_track_versions _500_tag_media; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_tag_media AFTER INSERT ON app_public.capture_track_versions FOR EACH ROW EXECUTE FUNCTION app_private.tg_capture_track_versions__tag_media();


--
-- Name: user_emails _500_verify_account_on_verified; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _500_verify_account_on_verified AFTER INSERT OR UPDATE OF is_verified ON app_public.user_emails FOR EACH ROW WHEN ((new.is_verified IS TRUE)) EXECUTE FUNCTION app_public.tg_user_emails__verify_account_on_verified();


--
-- Name: screen_control_requests _510_gql_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _510_gql_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.screen_control_requests FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('screenControlRequestUpdate', 'graphql:scr_req:$1', 'id');


--
-- Name: screen_control_requests _511_gql_per_screen_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _511_gql_per_screen_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.screen_control_requests FOR EACH ROW EXECUTE FUNCTION app_public.tg__graphql_subscription('screenControlRequestsUpdate', 'graphql:scr_reqs:$1', 'screen_id');


--
-- Name: screen_control_requests _512_gql_per_org_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _512_gql_per_org_notify AFTER INSERT OR DELETE OR UPDATE ON app_public.screen_control_requests FOR EACH ROW EXECUTE FUNCTION app_private.tg__notify_org_screen_control_request();


--
-- Name: screens _600_bump_heartbeat_on_project_assign; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _600_bump_heartbeat_on_project_assign AFTER INSERT ON app_public.screens FOR EACH ROW WHEN ((new.current_project_id IS NOT NULL)) EXECUTE FUNCTION app_private.tg__bump_screen_heartbeat_on_project_set();


--
-- Name: screens _600_bump_heartbeat_on_project_change; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _600_bump_heartbeat_on_project_change AFTER UPDATE OF current_project_id ON app_public.screens FOR EACH ROW WHEN (((new.current_project_id IS NOT NULL) AND (new.current_project_id IS DISTINCT FROM old.current_project_id))) EXECUTE FUNCTION app_private.tg__bump_screen_heartbeat_on_project_set();


--
-- Name: project_medias _900_cleanup_unused_media; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cleanup_unused_media AFTER DELETE ON app_public.project_medias FOR EACH ROW EXECUTE FUNCTION app_private.tg_project_medias__cleanup_unused_media();


--
-- Name: categories _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE OR UPDATE ON app_public.categories FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: organization_looks _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE OR UPDATE ON app_public.organization_looks FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: organization_outputs _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE OR UPDATE ON app_public.organization_outputs FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: project_medias _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE ON app_public.project_medias FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('project_id', 'project');


--
-- Name: project_tags _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE OR UPDATE ON app_public.project_tags FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('project_id', 'project');


--
-- Name: screens _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE OR UPDATE ON app_public.screens FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: tags _900_cloud_sync_hint; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint AFTER INSERT OR DELETE OR UPDATE ON app_public.tags FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: medias _900_cloud_sync_hint_delete; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint_delete AFTER DELETE ON app_public.medias FOR EACH ROW EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: projects _900_cloud_sync_hint_delete; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint_delete AFTER DELETE ON app_public.projects FOR EACH ROW WHEN ((NOT old.is_temporary)) EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: medias _900_cloud_sync_hint_insert; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint_insert AFTER INSERT ON app_public.medias FOR EACH ROW WHEN (new.is_complete) EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: projects _900_cloud_sync_hint_insert; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint_insert AFTER INSERT ON app_public.projects FOR EACH ROW WHEN ((NOT new.is_temporary)) EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: medias _900_cloud_sync_hint_update; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint_update AFTER UPDATE ON app_public.medias FOR EACH ROW WHEN ((((((old.is_complete IS DISTINCT FROM new.is_complete) OR (old.media_name IS DISTINCT FROM new.media_name)) OR (old.original_name IS DISTINCT FROM new.original_name)) OR (old.tags IS DISTINCT FROM new.tags)) AND new.is_complete)) EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: projects _900_cloud_sync_hint_update; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_cloud_sync_hint_update AFTER UPDATE ON app_public.projects FOR EACH ROW WHEN (((((((old.name IS DISTINCT FROM new.name) OR (old.target_date IS DISTINCT FROM new.target_date)) OR (old.target_time IS DISTINCT FROM new.target_time)) OR (old.category_id IS DISTINCT FROM new.category_id)) OR (old.is_temporary IS DISTINCT FROM new.is_temporary)) OR (old.deleted_at IS DISTINCT FROM new.deleted_at))) EXECUTE FUNCTION app_private.tg__cloud_sync_hint('organization_id');


--
-- Name: capture_tracks _900_delete_pieces; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_delete_pieces AFTER DELETE ON app_public.capture_tracks FOR EACH ROW EXECUTE FUNCTION app_private.tg_capture_tracks__delete_pieces();


--
-- Name: organization_looks _900_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_notify AFTER INSERT OR UPDATE ON app_public.organization_looks FOR EACH ROW EXECUTE FUNCTION app_private.tg_organization_looks__notify();


--
-- Name: organization_outputs _900_notify; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_notify AFTER INSERT OR UPDATE ON app_public.organization_outputs FOR EACH ROW EXECUTE FUNCTION app_private.tg_organization_outputs__notify();


--
-- Name: users _900_queue_welcome_email; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_queue_welcome_email AFTER UPDATE OF is_verified ON app_public.users FOR EACH ROW WHEN (((old.is_verified IS FALSE) AND (new.is_verified IS TRUE))) EXECUTE FUNCTION app_private.tg_users__queue_welcome_email();


--
-- Name: user_emails _900_send_verification_email; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_send_verification_email AFTER INSERT ON app_public.user_emails FOR EACH ROW WHEN ((new.is_verified IS FALSE)) EXECUTE FUNCTION app_private.tg__add_job('user_emails__send_verification');


--
-- Name: capture_sources _900_sign_out_removed; Type: TRIGGER; Schema: app_public; Owner: -
--

CREATE TRIGGER _900_sign_out_removed AFTER INSERT OR UPDATE OF removed_at ON app_public.capture_sources FOR EACH ROW WHEN ((new.removed_at IS NOT NULL)) EXECUTE FUNCTION app_private.tg_capture_sources__sign_out_removed();


--
-- Name: ai_usage ai_usage_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.ai_usage
    ADD CONSTRAINT ai_usage_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE SET NULL;


--
-- Name: ai_usage ai_usage_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.ai_usage
    ADD CONSTRAINT ai_usage_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: capture_invites capture_invites_created_by_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_invites
    ADD CONSTRAINT capture_invites_created_by_fkey FOREIGN KEY (created_by) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: capture_invites capture_invites_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_invites
    ADD CONSTRAINT capture_invites_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: capture_invites capture_invites_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_invites
    ADD CONSTRAINT capture_invites_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: capture_source_secrets capture_source_secrets_source_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_source_secrets
    ADD CONSTRAINT capture_source_secrets_source_id_fkey FOREIGN KEY (source_id) REFERENCES app_public.capture_sources(id) ON DELETE CASCADE;


--
-- Name: capture_track_pieces capture_track_pieces_track_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_track_pieces
    ADD CONSTRAINT capture_track_pieces_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_public.capture_tracks(id) ON DELETE CASCADE;


--
-- Name: capture_track_uploads capture_track_uploads_track_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_track_uploads
    ADD CONSTRAINT capture_track_uploads_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_public.capture_tracks(id) ON DELETE CASCADE;


--
-- Name: capture_transcript_lines capture_transcript_lines_track_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_transcript_lines
    ADD CONSTRAINT capture_transcript_lines_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_private.capture_voice_checks(track_id) ON DELETE CASCADE;


--
-- Name: capture_voice_checks capture_voice_checks_track_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_voice_checks
    ADD CONSTRAINT capture_voice_checks_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_public.capture_tracks(id) ON DELETE CASCADE;


--
-- Name: capture_voice_levels capture_voice_levels_track_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_voice_levels
    ADD CONSTRAINT capture_voice_levels_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_public.capture_tracks(id) ON DELETE CASCADE;


--
-- Name: capture_voice_parts capture_voice_parts_track_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.capture_voice_parts
    ADD CONSTRAINT capture_voice_parts_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_private.capture_voice_checks(track_id) ON DELETE CASCADE;


--
-- Name: cloud_sync_presence cloud_sync_presence_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.cloud_sync_presence
    ADD CONSTRAINT cloud_sync_presence_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: cloud_sync_rejections cloud_sync_rejections_cloud_connection_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.cloud_sync_rejections
    ADD CONSTRAINT cloud_sync_rejections_cloud_connection_id_fkey FOREIGN KEY (cloud_connection_id) REFERENCES app_public.cloud_connections(id) ON DELETE CASCADE;


--
-- Name: cloud_sync_rows cloud_sync_rows_cloud_connection_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.cloud_sync_rows
    ADD CONSTRAINT cloud_sync_rows_cloud_connection_id_fkey FOREIGN KEY (cloud_connection_id) REFERENCES app_public.cloud_connections(id) ON DELETE CASCADE;


--
-- Name: integration_intents integration_intents_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.integration_intents
    ADD CONSTRAINT integration_intents_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: integration_intents integration_intents_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.integration_intents
    ADD CONSTRAINT integration_intents_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: organization_billing organization_billing_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_billing
    ADD CONSTRAINT organization_billing_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_lifetime_purchases organization_lifetime_purchases_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_lifetime_purchases
    ADD CONSTRAINT organization_lifetime_purchases_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_sponsorships organization_sponsorships_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.organization_sponsorships
    ADD CONSTRAINT organization_sponsorships_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: past_session_checks past_session_checks_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.past_session_checks
    ADD CONSTRAINT past_session_checks_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: past_session_guesses past_session_guesses_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.past_session_guesses
    ADD CONSTRAINT past_session_guesses_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: project_document_checkpoints project_document_checkpoints_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_document_checkpoints
    ADD CONSTRAINT project_document_checkpoints_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: project_document_updates project_document_updates_author_screen_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_document_updates
    ADD CONSTRAINT project_document_updates_author_screen_id_fkey FOREIGN KEY (author_screen_id) REFERENCES app_public.screens(id) ON DELETE SET NULL;


--
-- Name: project_document_updates project_document_updates_author_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_document_updates
    ADD CONSTRAINT project_document_updates_author_user_id_fkey FOREIGN KEY (author_user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: project_document_updates project_document_updates_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_document_updates
    ADD CONSTRAINT project_document_updates_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: project_recording_sync project_recording_sync_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.project_recording_sync
    ADD CONSTRAINT project_recording_sync_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: recording_medias recording_medias_media_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.recording_medias
    ADD CONSTRAINT recording_medias_media_id_fkey FOREIGN KEY (media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: recording_medias recording_medias_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.recording_medias
    ADD CONSTRAINT recording_medias_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: renderer_sessions renderer_sessions_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.renderer_sessions
    ADD CONSTRAINT renderer_sessions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: renderer_sessions renderer_sessions_project_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.renderer_sessions
    ADD CONSTRAINT renderer_sessions_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE SET NULL;


--
-- Name: renderer_sessions renderer_sessions_screen_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.renderer_sessions
    ADD CONSTRAINT renderer_sessions_screen_id_fkey FOREIGN KEY (screen_id) REFERENCES app_public.screens(id) ON DELETE SET NULL;


--
-- Name: renderer_sessions renderer_sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.renderer_sessions
    ADD CONSTRAINT renderer_sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: sessions sessions_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.sessions
    ADD CONSTRAINT sessions_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: slide_infos slide_infos_media_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.slide_infos
    ADD CONSTRAINT slide_infos_media_id_fkey FOREIGN KEY (media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: sponsorship_applications sponsorship_applications_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.sponsorship_applications
    ADD CONSTRAINT sponsorship_applications_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: sponsorship_applications sponsorship_applications_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.sponsorship_applications
    ADD CONSTRAINT sponsorship_applications_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: user_apps user_apps_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_apps
    ADD CONSTRAINT user_apps_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: user_authentication_secrets user_authentication_secrets_user_authentication_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_authentication_secrets
    ADD CONSTRAINT user_authentication_secrets_user_authentication_id_fkey FOREIGN KEY (user_authentication_id) REFERENCES app_public.user_authentications(id) ON DELETE CASCADE;


--
-- Name: user_email_secrets user_email_secrets_user_email_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_email_secrets
    ADD CONSTRAINT user_email_secrets_user_email_id_fkey FOREIGN KEY (user_email_id) REFERENCES app_public.user_emails(id) ON DELETE CASCADE;


--
-- Name: user_lifecycle_emails user_lifecycle_emails_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_lifecycle_emails
    ADD CONSTRAINT user_lifecycle_emails_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: user_secrets user_secrets_user_id_fkey; Type: FK CONSTRAINT; Schema: app_private; Owner: -
--

ALTER TABLE ONLY app_private.user_secrets
    ADD CONSTRAINT user_secrets_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: capture_mixes capture_mixes_created_by_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_mixes
    ADD CONSTRAINT capture_mixes_created_by_fkey FOREIGN KEY (created_by) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: capture_mixes capture_mixes_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_mixes
    ADD CONSTRAINT capture_mixes_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: capture_mixes capture_mixes_take_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_mixes
    ADD CONSTRAINT capture_mixes_take_id_fkey FOREIGN KEY (take_id) REFERENCES app_public.capture_takes(id) ON DELETE CASCADE;


--
-- Name: capture_sources capture_sources_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_sources
    ADD CONSTRAINT capture_sources_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: capture_sources capture_sources_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_sources
    ADD CONSTRAINT capture_sources_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: capture_takes capture_takes_cancelled_by_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_takes
    ADD CONSTRAINT capture_takes_cancelled_by_fkey FOREIGN KEY (cancelled_by) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: capture_takes capture_takes_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_takes
    ADD CONSTRAINT capture_takes_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: capture_takes capture_takes_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_takes
    ADD CONSTRAINT capture_takes_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: capture_takes capture_takes_started_by_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_takes
    ADD CONSTRAINT capture_takes_started_by_fkey FOREIGN KEY (started_by) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: capture_takes capture_takes_stopped_by_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_takes
    ADD CONSTRAINT capture_takes_stopped_by_fkey FOREIGN KEY (stopped_by) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: capture_track_versions capture_track_versions_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_media_id_fkey FOREIGN KEY (media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: capture_track_versions capture_track_versions_opus_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_opus_media_id_fkey FOREIGN KEY (opus_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: capture_track_versions capture_track_versions_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: capture_track_versions capture_track_versions_peaks_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_peaks_media_id_fkey FOREIGN KEY (peaks_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: capture_track_versions capture_track_versions_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: capture_track_versions capture_track_versions_track_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_track_versions
    ADD CONSTRAINT capture_track_versions_track_id_fkey FOREIGN KEY (track_id) REFERENCES app_public.capture_tracks(id) ON DELETE CASCADE;


--
-- Name: capture_tracks capture_tracks_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_tracks
    ADD CONSTRAINT capture_tracks_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: capture_tracks capture_tracks_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_tracks
    ADD CONSTRAINT capture_tracks_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: capture_tracks capture_tracks_source_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_tracks
    ADD CONSTRAINT capture_tracks_source_id_fkey FOREIGN KEY (source_id) REFERENCES app_public.capture_sources(id) ON DELETE CASCADE;


--
-- Name: capture_tracks capture_tracks_take_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.capture_tracks
    ADD CONSTRAINT capture_tracks_take_id_fkey FOREIGN KEY (take_id) REFERENCES app_public.capture_takes(id) ON DELETE CASCADE;


--
-- Name: categories categories_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.categories
    ADD CONSTRAINT categories_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: categories categories_template_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.categories
    ADD CONSTRAINT categories_template_project_id_fkey FOREIGN KEY (template_project_id) REFERENCES app_public.projects(id) ON DELETE SET NULL;


--
-- Name: client_plugin_drafts client_plugin_drafts_client_plugin_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugin_drafts
    ADD CONSTRAINT client_plugin_drafts_client_plugin_id_fkey FOREIGN KEY (client_plugin_id) REFERENCES app_public.client_plugins(id) ON DELETE CASCADE;


--
-- Name: client_plugin_versions client_plugin_versions_client_plugin_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugin_versions
    ADD CONSTRAINT client_plugin_versions_client_plugin_id_fkey FOREIGN KEY (client_plugin_id) REFERENCES app_public.client_plugins(id) ON DELETE CASCADE;


--
-- Name: client_plugins client_plugins_latest_version_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugins
    ADD CONSTRAINT client_plugins_latest_version_id_fkey FOREIGN KEY (latest_version_id) REFERENCES app_public.client_plugin_versions(id) ON DELETE SET NULL;


--
-- Name: client_plugins client_plugins_owner_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.client_plugins
    ADD CONSTRAINT client_plugins_owner_organization_id_fkey FOREIGN KEY (owner_organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: cloud_connections cloud_connections_creator_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.cloud_connections
    ADD CONSTRAINT cloud_connections_creator_user_id_fkey FOREIGN KEY (creator_user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: cloud_connections cloud_connections_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.cloud_connections
    ADD CONSTRAINT cloud_connections_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: cloud_sync_runs cloud_sync_runs_cloud_connection_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.cloud_sync_runs
    ADD CONSTRAINT cloud_sync_runs_cloud_connection_id_fkey FOREIGN KEY (cloud_connection_id) REFERENCES app_public.cloud_connections(id) ON DELETE CASCADE;


--
-- Name: cloud_sync_runs cloud_sync_runs_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.cloud_sync_runs
    ADD CONSTRAINT cloud_sync_runs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: media_audio_metadata media_audio_metadata_audio_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_audio_metadata
    ADD CONSTRAINT media_audio_metadata_audio_media_id_fkey FOREIGN KEY (audio_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_audio_metadata media_audio_metadata_cover_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_audio_metadata
    ADD CONSTRAINT media_audio_metadata_cover_media_id_fkey FOREIGN KEY (cover_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: media_audio_metadata media_audio_metadata_playback_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_audio_metadata
    ADD CONSTRAINT media_audio_metadata_playback_media_id_fkey FOREIGN KEY (playback_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: media_dependencies media_dependencies_child_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_dependencies
    ADD CONSTRAINT media_dependencies_child_media_id_fkey FOREIGN KEY (child_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_dependencies media_dependencies_parent_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_dependencies
    ADD CONSTRAINT media_dependencies_parent_media_id_fkey FOREIGN KEY (parent_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_font_metadata media_font_metadata_font_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_font_metadata
    ADD CONSTRAINT media_font_metadata_font_media_id_fkey FOREIGN KEY (font_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_image_metadata media_image_metadata_image_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_image_metadata
    ADD CONSTRAINT media_image_metadata_image_media_id_fkey FOREIGN KEY (image_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_image_sizes media_image_sizes_image_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_image_sizes
    ADD CONSTRAINT media_image_sizes_image_media_id_fkey FOREIGN KEY (image_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_image_sizes media_image_sizes_processed_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_image_sizes
    ADD CONSTRAINT media_image_sizes_processed_media_id_fkey FOREIGN KEY (processed_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: media_video_metadata media_video_metadata_hls_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_video_metadata
    ADD CONSTRAINT media_video_metadata_hls_media_id_fkey FOREIGN KEY (hls_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: media_video_metadata media_video_metadata_mp4_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_video_metadata
    ADD CONSTRAINT media_video_metadata_mp4_media_id_fkey FOREIGN KEY (mp4_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: media_video_metadata media_video_metadata_thumbnail_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_video_metadata
    ADD CONSTRAINT media_video_metadata_thumbnail_media_id_fkey FOREIGN KEY (thumbnail_media_id) REFERENCES app_public.medias(id) ON DELETE SET NULL;


--
-- Name: media_video_metadata media_video_metadata_video_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.media_video_metadata
    ADD CONSTRAINT media_video_metadata_video_media_id_fkey FOREIGN KEY (video_media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: medias medias_creator_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.medias
    ADD CONSTRAINT medias_creator_user_id_fkey FOREIGN KEY (creator_user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: medias medias_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.medias
    ADD CONSTRAINT medias_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_active_devices organization_active_devices_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_active_devices
    ADD CONSTRAINT organization_active_devices_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_client_plugins organization_client_plugins_client_plugin_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_client_plugins
    ADD CONSTRAINT organization_client_plugins_client_plugin_id_fkey FOREIGN KEY (client_plugin_id) REFERENCES app_public.client_plugins(id) ON DELETE CASCADE;


--
-- Name: organization_client_plugins organization_client_plugins_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_client_plugins
    ADD CONSTRAINT organization_client_plugins_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_client_plugins organization_client_plugins_pinned_version_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_client_plugins
    ADD CONSTRAINT organization_client_plugins_pinned_version_id_fkey FOREIGN KEY (pinned_version_id) REFERENCES app_public.client_plugin_versions(id) ON DELETE RESTRICT;


--
-- Name: organization_invitations organization_invitations_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_invitations
    ADD CONSTRAINT organization_invitations_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_invitations organization_invitations_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_invitations
    ADD CONSTRAINT organization_invitations_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: organization_join_requests organization_join_requests_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_join_requests
    ADD CONSTRAINT organization_join_requests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_join_requests organization_join_requests_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_join_requests
    ADD CONSTRAINT organization_join_requests_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: organization_looks organization_looks_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_looks
    ADD CONSTRAINT organization_looks_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_memberships organization_memberships_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_memberships
    ADD CONSTRAINT organization_memberships_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: organization_memberships organization_memberships_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_memberships
    ADD CONSTRAINT organization_memberships_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: organization_outputs organization_outputs_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.organization_outputs
    ADD CONSTRAINT organization_outputs_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: project_medias project_medias_media_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.project_medias
    ADD CONSTRAINT project_medias_media_id_fkey FOREIGN KEY (media_id) REFERENCES app_public.medias(id) ON DELETE CASCADE;


--
-- Name: project_medias project_medias_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.project_medias
    ADD CONSTRAINT project_medias_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: project_tags project_tags_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.project_tags
    ADD CONSTRAINT project_tags_project_id_fkey FOREIGN KEY (project_id) REFERENCES app_public.projects(id) ON DELETE CASCADE;


--
-- Name: project_tags project_tags_tag_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.project_tags
    ADD CONSTRAINT project_tags_tag_id_fkey FOREIGN KEY (tag_id) REFERENCES app_public.tags(id) ON DELETE CASCADE;


--
-- Name: projects projects_category_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.projects
    ADD CONSTRAINT projects_category_id_fkey FOREIGN KEY (category_id) REFERENCES app_public.categories(id) ON DELETE SET NULL;


--
-- Name: projects projects_creator_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.projects
    ADD CONSTRAINT projects_creator_user_id_fkey FOREIGN KEY (creator_user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: projects projects_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.projects
    ADD CONSTRAINT projects_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: screen_active_controllers screen_active_controllers_screen_guest_session_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_active_controllers
    ADD CONSTRAINT screen_active_controllers_screen_guest_session_id_fkey FOREIGN KEY (screen_guest_session_id) REFERENCES app_public.screen_guest_sessions(id) ON DELETE CASCADE;


--
-- Name: screen_active_controllers screen_active_controllers_screen_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_active_controllers
    ADD CONSTRAINT screen_active_controllers_screen_id_fkey FOREIGN KEY (screen_id) REFERENCES app_public.screens(id) ON DELETE CASCADE;


--
-- Name: screen_control_requests screen_control_requests_resolved_by_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_control_requests
    ADD CONSTRAINT screen_control_requests_resolved_by_user_id_fkey FOREIGN KEY (resolved_by_user_id) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: screen_control_requests screen_control_requests_screen_guest_session_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_control_requests
    ADD CONSTRAINT screen_control_requests_screen_guest_session_id_fkey FOREIGN KEY (screen_guest_session_id) REFERENCES app_public.screen_guest_sessions(id) ON DELETE CASCADE;


--
-- Name: screen_control_requests screen_control_requests_screen_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_control_requests
    ADD CONSTRAINT screen_control_requests_screen_id_fkey FOREIGN KEY (screen_id) REFERENCES app_public.screens(id) ON DELETE CASCADE;


--
-- Name: screen_guest_sessions screen_guest_sessions_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guest_sessions
    ADD CONSTRAINT screen_guest_sessions_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: screen_guest_sessions screen_guest_sessions_screen_guest_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guest_sessions
    ADD CONSTRAINT screen_guest_sessions_screen_guest_id_fkey FOREIGN KEY (screen_guest_id) REFERENCES app_public.screen_guests(id) ON DELETE CASCADE;


--
-- Name: screen_guest_sessions screen_guest_sessions_screen_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guest_sessions
    ADD CONSTRAINT screen_guest_sessions_screen_id_fkey FOREIGN KEY (screen_id) REFERENCES app_public.screens(id) ON DELETE CASCADE;


--
-- Name: screen_guests screen_guests_created_by_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guests
    ADD CONSTRAINT screen_guests_created_by_fkey FOREIGN KEY (created_by) REFERENCES app_public.users(id) ON DELETE SET NULL;


--
-- Name: screen_guests screen_guests_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_guests
    ADD CONSTRAINT screen_guests_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: screen_heartbeats screen_heartbeats_screen_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screen_heartbeats
    ADD CONSTRAINT screen_heartbeats_screen_id_fkey FOREIGN KEY (screen_id) REFERENCES app_public.screens(id) ON DELETE CASCADE;


--
-- Name: screens screens_current_project_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screens
    ADD CONSTRAINT screens_current_project_id_fkey FOREIGN KEY (current_project_id) REFERENCES app_public.projects(id) ON DELETE SET NULL;


--
-- Name: screens screens_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.screens
    ADD CONSTRAINT screens_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: tags tags_organization_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.tags
    ADD CONSTRAINT tags_organization_id_fkey FOREIGN KEY (organization_id) REFERENCES app_public.organizations(id) ON DELETE CASCADE;


--
-- Name: user_authentications user_authentications_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_authentications
    ADD CONSTRAINT user_authentications_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: user_email_preferences user_email_preferences_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_email_preferences
    ADD CONSTRAINT user_email_preferences_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: user_emails user_emails_user_id_fkey; Type: FK CONSTRAINT; Schema: app_public; Owner: -
--

ALTER TABLE ONLY app_public.user_emails
    ADD CONSTRAINT user_emails_user_id_fkey FOREIGN KEY (user_id) REFERENCES app_public.users(id) ON DELETE CASCADE;


--
-- Name: ai_usage; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.ai_usage ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_invites; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_invites ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_source_secrets; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_source_secrets ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_track_pieces; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_track_pieces ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_track_uploads; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_track_uploads ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_transcript_lines; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_transcript_lines ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_voice_checks; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_voice_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_voice_levels; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_voice_levels ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_voice_parts; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.capture_voice_parts ENABLE ROW LEVEL SECURITY;

--
-- Name: cloud_sync_rejections; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.cloud_sync_rejections ENABLE ROW LEVEL SECURITY;

--
-- Name: cloud_sync_rows; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.cloud_sync_rows ENABLE ROW LEVEL SECURITY;

--
-- Name: connect_pg_simple_sessions; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.connect_pg_simple_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: integration_intents; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.integration_intents ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_sponsorships; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.organization_sponsorships ENABLE ROW LEVEL SECURITY;

--
-- Name: past_session_checks; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.past_session_checks ENABLE ROW LEVEL SECURITY;

--
-- Name: past_session_guesses; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.past_session_guesses ENABLE ROW LEVEL SECURITY;

--
-- Name: project_document_checkpoints; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.project_document_checkpoints ENABLE ROW LEVEL SECURITY;

--
-- Name: project_document_updates; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.project_document_updates ENABLE ROW LEVEL SECURITY;

--
-- Name: project_recording_sync; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.project_recording_sync ENABLE ROW LEVEL SECURITY;

--
-- Name: sessions; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: slide_infos; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.slide_infos ENABLE ROW LEVEL SECURITY;

--
-- Name: sponsorship_applications; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.sponsorship_applications ENABLE ROW LEVEL SECURITY;

--
-- Name: user_apps; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.user_apps ENABLE ROW LEVEL SECURITY;

--
-- Name: user_authentication_secrets; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.user_authentication_secrets ENABLE ROW LEVEL SECURITY;

--
-- Name: user_email_secrets; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.user_email_secrets ENABLE ROW LEVEL SECURITY;

--
-- Name: user_secrets; Type: ROW SECURITY; Schema: app_private; Owner: -
--

ALTER TABLE app_private.user_secrets ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_mixes; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.capture_mixes ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_sources; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.capture_sources ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_takes; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.capture_takes ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_track_versions; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.capture_track_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_tracks; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.capture_tracks ENABLE ROW LEVEL SECURITY;

--
-- Name: categories; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.categories ENABLE ROW LEVEL SECURITY;

--
-- Name: client_plugin_drafts; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.client_plugin_drafts ENABLE ROW LEVEL SECURITY;

--
-- Name: client_plugin_versions; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.client_plugin_versions ENABLE ROW LEVEL SECURITY;

--
-- Name: client_plugins; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.client_plugins ENABLE ROW LEVEL SECURITY;

--
-- Name: cloud_connections; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.cloud_connections ENABLE ROW LEVEL SECURITY;

--
-- Name: cloud_sync_runs; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.cloud_sync_runs ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_mixes delete_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_for_org_member ON app_public.capture_mixes FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_sources delete_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_for_org_member ON app_public.capture_sources FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_takes delete_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_for_org_member ON app_public.capture_takes FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_track_versions delete_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_for_org_member ON app_public.capture_track_versions FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_tracks delete_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_for_org_member ON app_public.capture_tracks FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: cloud_connections delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.cloud_connections FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_active_devices delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.organization_active_devices FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_client_plugins delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.organization_client_plugins FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: project_medias delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.project_medias FOR DELETE USING (app_public.current_user_can_access_project(project_id));


--
-- Name: project_tags delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.project_tags FOR DELETE USING (app_public.current_user_can_access_project(project_id));


--
-- Name: screens delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.screens FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: user_authentications delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.user_authentications FOR DELETE USING ((user_id = app_public.current_user_id()));


--
-- Name: user_emails delete_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own ON app_public.user_emails FOR DELETE USING ((user_id = app_public.current_user_id()));


--
-- Name: categories delete_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own_org ON app_public.categories FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: media_dependencies delete_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own_org ON app_public.media_dependencies FOR DELETE USING (app_public.current_user_can_access_media(parent_media_id));


--
-- Name: projects delete_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own_org ON app_public.projects FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: tags delete_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY delete_own_org ON app_public.tags FOR DELETE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: medias hide_deleted; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY hide_deleted ON app_public.medias AS RESTRICTIVE FOR SELECT USING ((deleted_at IS NULL));


--
-- Name: projects hide_deleted; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY hide_deleted ON app_public.projects AS RESTRICTIVE USING ((deleted_at IS NULL));


--
-- Name: capture_mixes insert_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_for_org_member ON app_public.capture_mixes FOR INSERT WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND ((created_by IS NULL) OR (created_by = app_public.current_user_id())) AND (take_id IN ( SELECT t.id
   FROM app_public.capture_takes t
  WHERE (t.organization_id = capture_mixes.organization_id)))));


--
-- Name: capture_sources insert_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_for_org_member ON app_public.capture_sources FOR INSERT WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND app_hidden.project_in_organization(project_id, organization_id)));


--
-- Name: capture_takes insert_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_for_org_member ON app_public.capture_takes FOR INSERT WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND app_hidden.project_in_organization(project_id, organization_id)));


--
-- Name: capture_track_versions insert_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_for_org_member ON app_public.capture_track_versions FOR INSERT WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND (track_id IN ( SELECT t.id
   FROM app_public.capture_tracks t
  WHERE ((t.organization_id = capture_track_versions.organization_id) AND (t.project_id = capture_track_versions.project_id)))) AND (media_id IN ( SELECT m.id
   FROM app_public.medias m
  WHERE (m.organization_id = capture_track_versions.organization_id)))));


--
-- Name: capture_tracks insert_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_for_org_member ON app_public.capture_tracks FOR INSERT WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND app_hidden.project_in_organization(project_id, organization_id) AND (take_id IN ( SELECT t.id
   FROM app_public.capture_takes t
  WHERE (t.project_id = capture_tracks.project_id))) AND (source_id IN ( SELECT s.id
   FROM app_public.capture_sources s
  WHERE (s.project_id = capture_tracks.project_id)))));


--
-- Name: organization_active_devices insert_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own ON app_public.organization_active_devices FOR INSERT WITH CHECK ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_client_plugins insert_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own ON app_public.organization_client_plugins FOR INSERT WITH CHECK ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: project_medias insert_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own ON app_public.project_medias FOR INSERT WITH CHECK (app_public.current_user_can_access_project(project_id));


--
-- Name: screens insert_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own ON app_public.screens FOR INSERT WITH CHECK ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: user_emails insert_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own ON app_public.user_emails FOR INSERT WITH CHECK (((user_id = app_public.current_user_id()) AND (EXISTS ( SELECT 1
   FROM app_public.users
  WHERE ((users.id = app_public.current_user_id()) AND (users.is_verified IS TRUE))))));


--
-- Name: projects insert_own_creator; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_creator ON app_public.projects FOR INSERT WITH CHECK ((creator_user_id = app_public.current_user_id()));


--
-- Name: categories insert_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_org ON app_public.categories FOR INSERT WITH CHECK ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: media_dependencies insert_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_org ON app_public.media_dependencies FOR INSERT WITH CHECK (app_public.current_user_can_access_media(parent_media_id));


--
-- Name: projects insert_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_org ON app_public.projects FOR INSERT WITH CHECK ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: tags insert_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_org ON app_public.tags FOR INSERT WITH CHECK ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: project_tags insert_own_project; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_project ON app_public.project_tags FOR INSERT WITH CHECK (app_public.current_user_can_access_project(project_id));


--
-- Name: project_tags insert_own_tag; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY insert_own_tag ON app_public.project_tags FOR INSERT WITH CHECK (app_public.current_user_can_access_tag(tag_id));


--
-- Name: client_plugin_drafts manage_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY manage_own ON app_public.client_plugin_drafts USING ((client_plugin_id IN ( SELECT client_plugins.id
   FROM app_public.client_plugins
  WHERE (client_plugins.owner_organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))))) WITH CHECK ((client_plugin_id IN ( SELECT client_plugins.id
   FROM app_public.client_plugins
  WHERE (client_plugins.owner_organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: client_plugin_versions manage_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY manage_own ON app_public.client_plugin_versions USING ((client_plugin_id IN ( SELECT client_plugins.id
   FROM app_public.client_plugins
  WHERE (client_plugins.owner_organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))))) WITH CHECK ((client_plugin_id IN ( SELECT client_plugins.id
   FROM app_public.client_plugins
  WHERE (client_plugins.owner_organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: client_plugins manage_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY manage_own ON app_public.client_plugins USING ((owner_organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))) WITH CHECK ((owner_organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: media_audio_metadata; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.media_audio_metadata ENABLE ROW LEVEL SECURITY;

--
-- Name: media_dependencies; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.media_dependencies ENABLE ROW LEVEL SECURITY;

--
-- Name: media_font_metadata; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.media_font_metadata ENABLE ROW LEVEL SECURITY;

--
-- Name: media_image_metadata; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.media_image_metadata ENABLE ROW LEVEL SECURITY;

--
-- Name: media_image_sizes; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.media_image_sizes ENABLE ROW LEVEL SECURITY;

--
-- Name: media_video_metadata; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.media_video_metadata ENABLE ROW LEVEL SECURITY;

--
-- Name: medias; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.medias ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_active_devices; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_active_devices ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_client_plugins; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_client_plugins ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_invitations; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_invitations ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_join_requests; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_join_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_looks; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_looks ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_memberships; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_memberships ENABLE ROW LEVEL SECURITY;

--
-- Name: organization_outputs; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organization_outputs ENABLE ROW LEVEL SECURITY;

--
-- Name: organizations; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.organizations ENABLE ROW LEVEL SECURITY;

--
-- Name: project_medias; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.project_medias ENABLE ROW LEVEL SECURITY;

--
-- Name: project_tags; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.project_tags ENABLE ROW LEVEL SECURITY;

--
-- Name: projects; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.projects ENABLE ROW LEVEL SECURITY;

--
-- Name: screen_active_controllers; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.screen_active_controllers ENABLE ROW LEVEL SECURITY;

--
-- Name: screen_control_requests; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.screen_control_requests ENABLE ROW LEVEL SECURITY;

--
-- Name: screen_guest_sessions; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.screen_guest_sessions ENABLE ROW LEVEL SECURITY;

--
-- Name: screen_guests; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.screen_guests ENABLE ROW LEVEL SECURITY;

--
-- Name: screen_heartbeats; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.screen_heartbeats ENABLE ROW LEVEL SECURITY;

--
-- Name: screens; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.screens ENABLE ROW LEVEL SECURITY;

--
-- Name: users select_all; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_all ON app_public.users FOR SELECT USING (true);


--
-- Name: projects select_as_screen_current_for_guest_seat; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_as_screen_current_for_guest_seat ON app_public.projects FOR SELECT USING ((EXISTS ( SELECT 1
   FROM (app_public.screens s
     JOIN app_public.screen_active_controllers ac ON ((ac.screen_id = s.id)))
  WHERE ((s.current_project_id = projects.id) AND (ac.screen_guest_session_id = app_public.current_screen_guest_session_id())))));


--
-- Name: projects select_as_screen_current_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_as_screen_current_for_org_member ON app_public.projects FOR SELECT USING ((EXISTS ( SELECT 1
   FROM app_public.screens s
  WHERE ((s.current_project_id = projects.id) AND (s.organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))))));


--
-- Name: organizations select_for_guest_session; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_guest_session ON app_public.organizations FOR SELECT USING ((id = (app_public.current_screen_guest_session()).organization_id));


--
-- Name: screen_heartbeats select_for_guest_session; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_guest_session ON app_public.screen_heartbeats FOR SELECT USING ((screen_id = (app_public.current_screen_guest_session()).screen_id));


--
-- Name: screens select_for_guest_session; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_guest_session ON app_public.screens FOR SELECT USING ((id = (app_public.current_screen_guest_session()).screen_id));


--
-- Name: capture_mixes select_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_org_member ON app_public.capture_mixes FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_sources select_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_org_member ON app_public.capture_sources FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_takes select_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_org_member ON app_public.capture_takes FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_track_versions select_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_org_member ON app_public.capture_track_versions FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: capture_tracks select_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_org_member ON app_public.capture_tracks FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: screen_heartbeats select_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_for_org_member ON app_public.screen_heartbeats FOR SELECT USING ((screen_id IN ( SELECT screens.id
   FROM app_public.screens
  WHERE (screens.organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: screen_active_controllers select_guest_session; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_guest_session ON app_public.screen_active_controllers FOR SELECT USING ((screen_guest_session_id = app_public.current_screen_guest_session_id()));


--
-- Name: screen_control_requests select_guest_session; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_guest_session ON app_public.screen_control_requests FOR SELECT USING ((screen_guest_session_id = app_public.current_screen_guest_session_id()));


--
-- Name: client_plugin_versions select_installed; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_installed ON app_public.client_plugin_versions FOR SELECT USING ((client_plugin_id IN ( SELECT ocp.client_plugin_id
   FROM app_public.organization_client_plugins ocp
  WHERE (ocp.organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: client_plugins select_installed; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_installed ON app_public.client_plugins FOR SELECT USING ((id IN ( SELECT ocp.client_plugin_id
   FROM app_public.organization_client_plugins ocp
  WHERE (ocp.organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: organization_memberships select_invited; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_invited ON app_public.organization_memberships FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_invited_organization_ids() AS current_user_invited_organization_ids)));


--
-- Name: organizations select_invited; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_invited ON app_public.organizations FOR SELECT USING ((id IN ( SELECT app_public.current_user_invited_organization_ids() AS current_user_invited_organization_ids)));


--
-- Name: organization_memberships select_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_member ON app_public.organization_memberships FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organizations select_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_member ON app_public.organizations FOR SELECT USING ((id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: screen_guest_sessions select_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_member ON app_public.screen_guest_sessions FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: screen_guests select_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_member ON app_public.screen_guests FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_join_requests select_organization; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_organization ON app_public.organization_join_requests FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: cloud_connections select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.cloud_connections FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: cloud_sync_runs select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.cloud_sync_runs FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: medias select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.medias FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_active_devices select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.organization_active_devices FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_client_plugins select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.organization_client_plugins FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_looks select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.organization_looks FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_outputs select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.organization_outputs FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: project_medias select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.project_medias FOR SELECT USING (app_public.current_user_can_access_project(project_id));


--
-- Name: project_tags select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.project_tags FOR SELECT USING (app_public.current_user_can_access_project(project_id));


--
-- Name: projects select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.projects FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: screen_active_controllers select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.screen_active_controllers FOR SELECT USING ((screen_id IN ( SELECT screens.id
   FROM app_public.screens
  WHERE (screens.organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: screen_control_requests select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.screen_control_requests FOR SELECT USING ((screen_id IN ( SELECT screens.id
   FROM app_public.screens
  WHERE (screens.organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)))));


--
-- Name: screens select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.screens FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: user_authentications select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.user_authentications FOR SELECT USING ((user_id = app_public.current_user_id()));


--
-- Name: user_email_preferences select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.user_email_preferences FOR SELECT USING ((user_id = app_public.current_user_id()));


--
-- Name: user_emails select_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own ON app_public.user_emails FOR SELECT USING ((user_id = app_public.current_user_id()));


--
-- Name: media_audio_metadata select_own_media; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_media ON app_public.media_audio_metadata FOR SELECT USING (app_public.current_user_can_access_media(audio_media_id));


--
-- Name: media_font_metadata select_own_media; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_media ON app_public.media_font_metadata FOR SELECT USING ((app_public.current_user_can_access_media(font_media_id) OR (EXISTS ( SELECT 1
   FROM ( SELECT DISTINCT p.organization_id
           FROM app_public.projects p) visible
  WHERE app_hidden.is_font_of_organization(media_font_metadata.font_media_id, visible.organization_id)))));


--
-- Name: media_image_metadata select_own_media; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_media ON app_public.media_image_metadata FOR SELECT USING (app_public.current_user_can_access_media(image_media_id));


--
-- Name: media_image_sizes select_own_media; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_media ON app_public.media_image_sizes FOR SELECT USING (app_public.current_user_can_access_media(image_media_id));


--
-- Name: media_video_metadata select_own_media; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_media ON app_public.media_video_metadata FOR SELECT USING (app_public.current_user_can_access_media(video_media_id));


--
-- Name: categories select_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_org ON app_public.categories FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: media_dependencies select_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_org ON app_public.media_dependencies FOR SELECT USING (app_public.current_user_can_access_media(parent_media_id));


--
-- Name: tags select_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_own_org ON app_public.tags FOR SELECT USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: client_plugin_versions select_public; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_public ON app_public.client_plugin_versions FOR SELECT USING ((client_plugin_id IN ( SELECT client_plugins.id
   FROM app_public.client_plugins
  WHERE ((client_plugins.visibility = 'public'::app_public.client_plugin_visibility) AND (client_plugins.review_status = 'approved'::app_public.client_plugin_review_status)))));


--
-- Name: client_plugins select_public; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_public ON app_public.client_plugins FOR SELECT USING (((visibility = 'public'::app_public.client_plugin_visibility) AND (review_status = 'approved'::app_public.client_plugin_review_status)));


--
-- Name: organizations select_public; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_public ON app_public.organizations FOR SELECT USING ((is_public IS TRUE));


--
-- Name: projects select_public; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_public ON app_public.projects FOR SELECT USING ((is_public IS TRUE));


--
-- Name: screen_active_controllers select_same_screen_guest; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_same_screen_guest ON app_public.screen_active_controllers FOR SELECT USING ((screen_id = (app_public.current_screen_guest_session()).screen_id));


--
-- Name: screen_guest_sessions select_self; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY select_self ON app_public.screen_guest_sessions FOR SELECT USING ((id = app_public.current_screen_guest_session_id()));


--
-- Name: tags; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.tags ENABLE ROW LEVEL SECURITY;

--
-- Name: capture_mixes update_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_for_org_member ON app_public.capture_mixes FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))) WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND (take_id IN ( SELECT t.id
   FROM app_public.capture_takes t
  WHERE (t.organization_id = capture_mixes.organization_id)))));


--
-- Name: capture_sources update_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_for_org_member ON app_public.capture_sources FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))) WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND app_hidden.project_in_organization(project_id, organization_id)));


--
-- Name: capture_takes update_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_for_org_member ON app_public.capture_takes FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))) WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND app_hidden.project_in_organization(project_id, organization_id)));


--
-- Name: capture_track_versions update_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_for_org_member ON app_public.capture_track_versions FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))) WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND (track_id IN ( SELECT t.id
   FROM app_public.capture_tracks t
  WHERE ((t.organization_id = capture_track_versions.organization_id) AND (t.project_id = capture_track_versions.project_id)))) AND (media_id IN ( SELECT m.id
   FROM app_public.medias m
  WHERE (m.organization_id = capture_track_versions.organization_id)))));


--
-- Name: capture_tracks update_for_org_member; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_for_org_member ON app_public.capture_tracks FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids))) WITH CHECK (((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)) AND app_hidden.project_in_organization(project_id, organization_id) AND (take_id IN ( SELECT t.id
   FROM app_public.capture_takes t
  WHERE (t.project_id = capture_tracks.project_id))) AND (source_id IN ( SELECT s.id
   FROM app_public.capture_sources s
  WHERE (s.project_id = capture_tracks.project_id)))));


--
-- Name: cloud_connections update_only_when_empty; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_only_when_empty ON app_public.cloud_connections FOR UPDATE USING ((target_organization_slug IS NULL));


--
-- Name: organization_active_devices update_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own ON app_public.organization_active_devices FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organization_client_plugins update_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own ON app_public.organization_client_plugins FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: screens update_own; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own ON app_public.screens FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: categories update_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own_org ON app_public.categories FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: cloud_connections update_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own_org ON app_public.cloud_connections FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: projects update_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own_org ON app_public.projects FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: tags update_own_org; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_own_org ON app_public.tags FOR UPDATE USING ((organization_id IN ( SELECT app_public.current_user_member_organization_ids() AS current_user_member_organization_ids)));


--
-- Name: organizations update_owner; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_owner ON app_public.organizations FOR UPDATE USING ((EXISTS ( SELECT 1
   FROM app_public.organization_memberships
  WHERE ((organization_memberships.organization_id = organizations.id) AND (organization_memberships.user_id = app_public.current_user_id()) AND (organization_memberships.is_owner IS TRUE)))));


--
-- Name: users update_self; Type: POLICY; Schema: app_public; Owner: -
--

CREATE POLICY update_self ON app_public.users FOR UPDATE USING ((id = app_public.current_user_id()));


--
-- Name: user_authentications; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.user_authentications ENABLE ROW LEVEL SECURITY;

--
-- Name: user_email_preferences; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.user_email_preferences ENABLE ROW LEVEL SECURITY;

--
-- Name: user_emails; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.user_emails ENABLE ROW LEVEL SECURITY;

--
-- Name: users; Type: ROW SECURITY; Schema: app_public; Owner: -
--

ALTER TABLE app_public.users ENABLE ROW LEVEL SECURITY;

--
-- Name: SCHEMA app_hidden; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA app_hidden TO theopenpresenter_alt4_visitor;


--
-- Name: SCHEMA app_public; Type: ACL; Schema: -; Owner: -
--

GRANT USAGE ON SCHEMA app_public TO theopenpresenter_alt4_visitor;


--
-- Name: SCHEMA public; Type: ACL; Schema: -; Owner: -
--

REVOKE USAGE ON SCHEMA public FROM PUBLIC;
GRANT USAGE ON SCHEMA public TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE projects; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(id) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(organization_id) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.creator_user_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(creator_user_id) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.slug; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(slug),UPDATE(slug) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(name),UPDATE(name) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.target_date; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(target_date),UPDATE(target_date) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.category_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(category_id),UPDATE(category_id) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.is_public; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(is_public),UPDATE(is_public) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN projects.target_time; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(target_time),UPDATE(target_time) ON TABLE app_public.projects TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION auto_capture_take_id(project app_public.projects); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.auto_capture_take_id(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.auto_capture_take_id(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION auto_capture_window(project app_public.projects); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.auto_capture_window(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.auto_capture_window(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION capture_window(project app_public.projects); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.capture_window(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.capture_window(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION check_capture_times(project_id uuid, except_take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.check_capture_times(project_id uuid, except_take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.check_capture_times(project_id uuid, except_take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION claim_capture_source(organization_id uuid, project_id uuid, device_key text, label text, kind text); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.claim_capture_source(organization_id uuid, project_id uuid, device_key text, label text, kind text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.claim_capture_source(organization_id uuid, project_id uuid, device_key text, label text, kind text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION copy_project_content(p_from uuid, p_to uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.copy_project_content(p_from uuid, p_to uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.copy_project_content(p_from uuid, p_to uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION is_font_of_organization(media_id uuid, organization_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.is_font_of_organization(media_id uuid, organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.is_font_of_organization(media_id uuid, organization_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION lock_project_for_capture(project_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.lock_project_for_capture(project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.lock_project_for_capture(project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION lock_project_for_capture_source(project_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.lock_project_for_capture_source(project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.lock_project_for_capture_source(project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE capture_takes; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE app_public.capture_takes TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION lock_take_for_capture(take_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.lock_take_for_capture(take_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.lock_take_for_capture(take_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organization_id_by_slug(p_slug text); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.organization_id_by_slug(p_slug text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.organization_id_by_slug(p_slug text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organization_plan(org_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.organization_plan(org_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.organization_plan(org_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organization_screen_limit(org_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.organization_screen_limit(org_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.organization_screen_limit(org_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION project_in_organization(project_id uuid, organization_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.project_in_organization(project_id uuid, organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.project_in_organization(project_id uuid, organization_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION project_window(project app_public.projects); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.project_window(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.project_window(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION restore_project(project_id uuid, organization_id uuid); Type: ACL; Schema: app_hidden; Owner: -
--

REVOKE ALL ON FUNCTION app_hidden.restore_project(project_id uuid, organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_hidden.restore_project(project_id uuid, organization_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION approve_sponsorship_application(application_id uuid, review_after interval, note text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.approve_sponsorship_application(application_id uuid, review_after interval, note text) FROM PUBLIC;


--
-- Name: FUNCTION assert_valid_password(new_password text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.assert_valid_password(new_password text) FROM PUBLIC;


--
-- Name: FUNCTION attach_cloud_sync_hints(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.attach_cloud_sync_hints() FROM PUBLIC;


--
-- Name: TABLE screen_guest_sessions; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.screen_guest_sessions TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION authenticate_screen_guest(p_screen_id uuid, p_secret text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.authenticate_screen_guest(p_screen_id uuid, p_secret text) FROM PUBLIC;


--
-- Name: FUNCTION claim_unverified_account(f_user_id uuid, f_email public.citext); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.claim_unverified_account(f_user_id uuid, f_email public.citext) FROM PUBLIC;


--
-- Name: FUNCTION current_session_can_control_screen(p_screen_id uuid); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.current_session_can_control_screen(p_screen_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION decline_sponsorship_application(application_id uuid, note text, send_email boolean); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.decline_sponsorship_application(application_id uuid, note text, send_email boolean) FROM PUBLIC;


--
-- Name: FUNCTION end_sponsorship(org_slug public.citext, note text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.end_sponsorship(org_slug public.citext, note text) FROM PUBLIC;


--
-- Name: TABLE organizations; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organizations.slug; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(slug) ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organizations.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(name) ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organizations.is_public; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(is_public) ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organizations.organization_type; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(organization_type) ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organizations.experimental_features_enabled; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(experimental_features_enabled) ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organizations.time_zone; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(time_zone) ON TABLE app_public.organizations TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION ensure_practice_organization(user_id uuid); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.ensure_practice_organization(user_id uuid) FROM PUBLIC;


--
-- Name: FUNCTION generate_screen_code(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.generate_screen_code() FROM PUBLIC;


--
-- Name: FUNCTION generate_unique_username(base text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.generate_unique_username(base text) FROM PUBLIC;


--
-- Name: FUNCTION grant_sponsorship(org_slug public.citext, review_after interval, note text, send_email boolean); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.grant_sponsorship(org_slug public.citext, review_after interval, note text, send_email boolean) FROM PUBLIC;


--
-- Name: TABLE users; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.users TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN users.username; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(username) ON TABLE app_public.users TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN users.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(name) ON TABLE app_public.users TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN users.avatar_url; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(avatar_url) ON TABLE app_public.users TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN users.onboarding_data; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(onboarding_data) ON TABLE app_public.users TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION link_or_register_user(f_user_id uuid, f_service character varying, f_identifier character varying, f_profile json, f_auth_details json); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.link_or_register_user(f_user_id uuid, f_service character varying, f_identifier character varying, f_profile json, f_auth_details json) FROM PUBLIC;


--
-- Name: FUNCTION login(username public.citext, password text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.login(username public.citext, password text) FROM PUBLIC;


--
-- Name: FUNCTION really_create_user(username public.citext, email text, email_is_verified boolean, name text, avatar_url text, password text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.really_create_user(username public.citext, email text, email_is_verified boolean, name text, avatar_url text, password text) FROM PUBLIC;


--
-- Name: FUNCTION recorded_media_ids(data bytea); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.recorded_media_ids(data bytea) FROM PUBLIC;


--
-- Name: FUNCTION register_user(f_service character varying, f_identifier character varying, f_profile json, f_auth_details json, f_email_is_verified boolean); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.register_user(f_service character varying, f_identifier character varying, f_profile json, f_auth_details json, f_email_is_verified boolean) FROM PUBLIC;


--
-- Name: FUNCTION renew_sponsorship(org_slug public.citext, review_after interval, note text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.renew_sponsorship(org_slug public.citext, review_after interval, note text) FROM PUBLIC;


--
-- Name: FUNCTION reset_password(user_id uuid, reset_token text, new_password text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.reset_password(user_id uuid, reset_token text, new_password text) FROM PUBLIC;


--
-- Name: FUNCTION set_email_subscription(p_user_id uuid, p_category app_public.email_category, p_subscribed boolean); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.set_email_subscription(p_user_id uuid, p_category app_public.email_category, p_subscribed boolean) FROM PUBLIC;


--
-- Name: FUNCTION tg__add_audit_job(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__add_audit_job() FROM PUBLIC;


--
-- Name: FUNCTION tg__add_job(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__add_job() FROM PUBLIC;


--
-- Name: FUNCTION tg__bump_screen_heartbeat_on_project_set(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__bump_screen_heartbeat_on_project_set() FROM PUBLIC;


--
-- Name: FUNCTION tg__cloud_sync_hint(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__cloud_sync_hint() FROM PUBLIC;


--
-- Name: FUNCTION tg__delete_temp_project_on_unassign(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__delete_temp_project_on_unassign() FROM PUBLIC;


--
-- Name: FUNCTION tg__notify_org_screen_control_request(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__notify_org_screen_control_request() FROM PUBLIC;


--
-- Name: FUNCTION tg__recording_id_in_commit_order(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__recording_id_in_commit_order() FROM PUBLIC;


--
-- Name: FUNCTION tg__timestamps(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg__timestamps() FROM PUBLIC;


--
-- Name: FUNCTION tg_capture_sources__sign_out_removed(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_capture_sources__sign_out_removed() FROM PUBLIC;


--
-- Name: FUNCTION tg_capture_track_versions__tag_media(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_capture_track_versions__tag_media() FROM PUBLIC;


--
-- Name: FUNCTION tg_capture_tracks__delete_pieces(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_capture_tracks__delete_pieces() FROM PUBLIC;


--
-- Name: FUNCTION tg_categories__default_sort_order(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_categories__default_sort_order() FROM PUBLIC;


--
-- Name: FUNCTION tg_categories__forbid_template_from_other_org(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_categories__forbid_template_from_other_org() FROM PUBLIC;


--
-- Name: FUNCTION tg_categories__reset_auto_created_through(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_categories__reset_auto_created_through() FROM PUBLIC;


--
-- Name: FUNCTION tg_categories__single_default(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_categories__single_default() FROM PUBLIC;


--
-- Name: FUNCTION tg_client_plugin_versions__autoinstall_for_owner(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_client_plugin_versions__autoinstall_for_owner() FROM PUBLIC;


--
-- Name: FUNCTION tg_media_dependencies__forbid_if_medias_within_different_org(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_media_dependencies__forbid_if_medias_within_different_org() FROM PUBLIC;


--
-- Name: FUNCTION tg_organization_looks__notify(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_organization_looks__notify() FROM PUBLIC;


--
-- Name: FUNCTION tg_organization_outputs__notify(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_organization_outputs__notify() FROM PUBLIC;


--
-- Name: FUNCTION tg_organizations__create_default_category(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_organizations__create_default_category() FROM PUBLIC;


--
-- Name: FUNCTION tg_organizations__time_zone(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_organizations__time_zone() FROM PUBLIC;


--
-- Name: FUNCTION tg_project_document_checkpoints__claim_media(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_project_document_checkpoints__claim_media() FROM PUBLIC;


--
-- Name: FUNCTION tg_project_document_updates__claim_media(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_project_document_updates__claim_media() FROM PUBLIC;


--
-- Name: FUNCTION tg_project_medias__cleanup_unused_media(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_project_medias__cleanup_unused_media() FROM PUBLIC;


--
-- Name: FUNCTION tg_project_tags__forbid_if_project_and_tag_within_different_org(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_project_tags__forbid_if_project_and_tag_within_different_org() FROM PUBLIC;


--
-- Name: FUNCTION tg_projects__forbid_if_category_is_not_same_org(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_projects__forbid_if_category_is_not_same_org() FROM PUBLIC;


--
-- Name: FUNCTION tg_projects__keep_deleted(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_projects__keep_deleted() FROM PUBLIC;


--
-- Name: FUNCTION tg_recording_medias__release(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_recording_medias__release() FROM PUBLIC;


--
-- Name: FUNCTION tg_screens__enforce_limit(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_screens__enforce_limit() FROM PUBLIC;


--
-- Name: FUNCTION tg_screens__set_code(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_screens__set_code() FROM PUBLIC;


--
-- Name: FUNCTION tg_tasks__update_project_updated_at(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_tasks__update_project_updated_at() FROM PUBLIC;


--
-- Name: FUNCTION tg_user_email_secrets__insert_with_user_email(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_user_email_secrets__insert_with_user_email() FROM PUBLIC;


--
-- Name: FUNCTION tg_user_secrets__clear_password_reset_required(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_user_secrets__clear_password_reset_required() FROM PUBLIC;


--
-- Name: FUNCTION tg_user_secrets__insert_with_user(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_user_secrets__insert_with_user() FROM PUBLIC;


--
-- Name: FUNCTION tg_users__queue_welcome_email(); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.tg_users__queue_welcome_email() FROM PUBLIC;


--
-- Name: FUNCTION user_wants_email(p_user_id uuid, p_category app_public.email_category); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.user_wants_email(p_user_id uuid, p_category app_public.email_category) FROM PUBLIC;


--
-- Name: FUNCTION uuid_from_media_id(media_id text); Type: ACL; Schema: app_private; Owner: -
--

REVOKE ALL ON FUNCTION app_private.uuid_from_media_id(media_id text) FROM PUBLIC;


--
-- Name: FUNCTION accept_invitation_to_organization(invitation_id uuid, code text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.accept_invitation_to_organization(invitation_id uuid, code text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.accept_invitation_to_organization(invitation_id uuid, code text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION accept_join_request_to_organization(request_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.accept_join_request_to_organization(request_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.accept_join_request_to_organization(request_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION apply_for_sponsorship(organization_id uuid, weekly_attendance integer, about_church text, intended_use text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.apply_for_sponsorship(organization_id uuid, weekly_attendance integer, about_church text, intended_use text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.apply_for_sponsorship(organization_id uuid, weekly_attendance integer, about_church text, intended_use text) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE capture_sources; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE app_public.capture_sources TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION capture_sources_last_seen_at(source app_public.capture_sources); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.capture_sources_last_seen_at(source app_public.capture_sources) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.capture_sources_last_seen_at(source app_public.capture_sources) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE capture_tracks; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE app_public.capture_tracks TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION capture_sources_latest_track(source app_public.capture_sources); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.capture_sources_latest_track(source app_public.capture_sources) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.capture_sources_latest_track(source app_public.capture_sources) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION capture_tracks_bytes_to_upload(track app_public.capture_tracks); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.capture_tracks_bytes_to_upload(track app_public.capture_tracks) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.capture_tracks_bytes_to_upload(track app_public.capture_tracks) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION capture_tracks_upload_status(track app_public.capture_tracks); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.capture_tracks_upload_status(track app_public.capture_tracks) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.capture_tracks_upload_status(track app_public.capture_tracks) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION change_password(old_password text, new_password text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.change_password(old_password text, new_password text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.change_password(old_password text, new_password text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION confirm_account_deletion(token text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.confirm_account_deletion(token text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.confirm_account_deletion(token text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION create_capture_invite(project_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.create_capture_invite(project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.create_capture_invite(project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION create_full_project(p_organization_id uuid, name text, slug text, tags uuid[], category_id uuid, target_date timestamp with time zone, template_project_id uuid, target_time time without time zone); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.create_full_project(p_organization_id uuid, name text, slug text, tags uuid[], category_id uuid, target_date timestamp with time zone, template_project_id uuid, target_time time without time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.create_full_project(p_organization_id uuid, name text, slug text, tags uuid[], category_id uuid, target_date timestamp with time zone, template_project_id uuid, target_time time without time zone) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION create_organization(slug public.citext, name text, organization_type app_public.organization_type, is_public boolean, with_default_categories boolean, time_zone text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.create_organization(slug public.citext, name text, organization_type app_public.organization_type, is_public boolean, with_default_categories boolean, time_zone text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.create_organization(slug public.citext, name text, organization_type app_public.organization_type, is_public boolean, with_default_categories boolean, time_zone text) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE screen_guests; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.screen_guests TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION create_screen_guest(organization_id uuid, display_name text, passcode text, email text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.create_screen_guest(organization_id uuid, display_name text, passcode text, email text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.create_screen_guest(organization_id uuid, display_name text, passcode text, email text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION create_temporary_project(screen_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.create_temporary_project(screen_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.create_temporary_project(screen_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_capture_takes(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_capture_takes() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_capture_takes() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_screen_guest_session(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_screen_guest_session() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_screen_guest_session() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_screen_guest_session_id(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_screen_guest_session_id() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_screen_guest_session_id() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_session_id(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_session_id() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_session_id() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION "current_user"(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public."current_user"() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public."current_user"() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_can_access_category(category_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_can_access_category(category_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_can_access_category(category_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_can_access_cloud_connection(cloud_connection_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_can_access_cloud_connection(cloud_connection_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_can_access_cloud_connection(cloud_connection_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_can_access_media(media_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_can_access_media(media_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_can_access_media(media_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_can_access_project(project_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_can_access_project(project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_can_access_project(project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_can_access_screen(screen_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_can_access_screen(screen_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_can_access_screen(screen_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_can_access_tag(tag_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_can_access_tag(tag_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_can_access_tag(tag_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_id(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_id() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_id() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_invited_organization_ids(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_invited_organization_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_invited_organization_ids() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION current_user_member_organization_ids(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.current_user_member_organization_ids() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.current_user_member_organization_ids() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION delete_organization(organization_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.delete_organization(organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.delete_organization(organization_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION delete_organization_look(organization_id uuid, key text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.delete_organization_look(organization_id uuid, key text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.delete_organization_look(organization_id uuid, key text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION delete_organization_output(organization_id uuid, key text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.delete_organization_output(organization_id uuid, key text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.delete_organization_output(organization_id uuid, key text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION delete_project(project_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.delete_project(project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.delete_project(project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION delete_screen_guest(id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.delete_screen_guest(id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.delete_screen_guest(id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION duplicate_project(project_id uuid, name text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.duplicate_project(project_id uuid, name text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.duplicate_project(project_id uuid, name text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION ensure_practice_organization(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.ensure_practice_organization() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.ensure_practice_organization() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION forgot_password(email public.citext); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.forgot_password(email public.citext) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.forgot_password(email public.citext) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION invitation_preview(invitation_id uuid, code text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.invitation_preview(invitation_id uuid, code text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.invitation_preview(invitation_id uuid, code text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION invite_to_organization(organization_id uuid, username public.citext, email public.citext); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.invite_to_organization(organization_id uuid, username public.citext, email public.citext) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.invite_to_organization(organization_id uuid, username public.citext, email public.citext) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION logout(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.logout() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.logout() TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE user_emails; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.user_emails TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN user_emails.email; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(email) ON TABLE app_public.user_emails TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION make_email_primary(email_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.make_email_primary(email_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.make_email_primary(email_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE media_font_metadata; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.media_font_metadata TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION media_font_metadata_css_url(f app_public.media_font_metadata); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.media_font_metadata_css_url(f app_public.media_font_metadata) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.media_font_metadata_css_url(f app_public.media_font_metadata) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION uuid_generate_v7(); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.uuid_generate_v7() FROM PUBLIC;
GRANT ALL ON FUNCTION public.uuid_generate_v7() TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE medias; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.medias TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION medias_is_font_stylesheet(m app_public.medias); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.medias_is_font_stylesheet(m app_public.medias) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.medias_is_font_stylesheet(m app_public.medias) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION merge_onboarding_data(patch jsonb); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.merge_onboarding_data(patch jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.merge_onboarding_data(patch jsonb) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organization_fonts(organization_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organization_fonts(organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organization_fonts(organization_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organization_for_invitation(invitation_id uuid, code text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organization_for_invitation(invitation_id uuid, code text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organization_for_invitation(invitation_id uuid, code text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_billing_info(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_billing_info(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_billing_info(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_billing_url(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_billing_url(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_billing_url(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_current_user_is_billing_contact(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_current_user_is_billing_contact(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_current_user_is_billing_contact(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_current_user_is_owner(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_current_user_is_owner(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_current_user_is_owner(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_plan(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_plan(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_plan(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_public_search(search_string text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_public_search(search_string text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_public_search(search_string text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_screen_limit(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_screen_limit(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_screen_limit(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION organizations_sponsorship_application(org app_public.organizations); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.organizations_sponsorship_application(org app_public.organizations) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.organizations_sponsorship_application(org app_public.organizations) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION project_by_org_and_slug(p_org_slug text, p_project_slug text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.project_by_org_and_slug(p_org_slug text, p_project_slug text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.project_by_org_and_slug(p_org_slug text, p_project_slug text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_audio_sources(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_audio_sources(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_audio_sources(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_auto_capture_skipped(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_auto_capture_skipped(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_auto_capture_skipped(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_auto_capture_starts_at(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_auto_capture_starts_at(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_auto_capture_starts_at(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_auto_capture_stops_at(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_auto_capture_stops_at(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_auto_capture_stops_at(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_cameras(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_cameras(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_cameras(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_current_capture_take(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_current_capture_take(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_current_capture_take(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_planned_capture_takes(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_planned_capture_takes(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_planned_capture_takes(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION projects_started_capture_takes(project app_public.projects); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.projects_started_capture_takes(project app_public.projects) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.projects_started_capture_takes(project app_public.projects) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION register_capture_camera(project_id uuid, device_key text, label text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.register_capture_camera(project_id uuid, device_key text, label text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.register_capture_camera(project_id uuid, device_key text, label text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION register_capture_source(project_id uuid, device_key text, label text, kind text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.register_capture_source(project_id uuid, device_key text, label text, kind text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.register_capture_source(project_id uuid, device_key text, label text, kind text) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE screens; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(organization_id) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(name),UPDATE(name) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.slug; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(slug),UPDATE(slug) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.current_project_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(current_project_id),UPDATE(current_project_id) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.current_renderer_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(current_renderer_id),UPDATE(current_renderer_id) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.registered_guest_enabled; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(registered_guest_enabled),UPDATE(registered_guest_enabled) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.registered_guest_on_empty_policy; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(registered_guest_on_empty_policy),UPDATE(registered_guest_on_empty_policy) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.registered_guest_on_takeover_policy; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(registered_guest_on_takeover_policy),UPDATE(registered_guest_on_takeover_policy) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.registered_guest_on_takeover_after_seconds; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(registered_guest_on_takeover_after_seconds),UPDATE(registered_guest_on_takeover_after_seconds) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.anon_guest_enabled; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(anon_guest_enabled),UPDATE(anon_guest_enabled) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.anon_guest_on_empty_policy; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(anon_guest_on_empty_policy),UPDATE(anon_guest_on_empty_policy) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.anon_guest_on_takeover_policy; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(anon_guest_on_takeover_policy),UPDATE(anon_guest_on_takeover_policy) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.anon_guest_on_takeover_after_seconds; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(anon_guest_on_takeover_after_seconds),UPDATE(anon_guest_on_takeover_after_seconds) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.idle_policy; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(idle_policy),UPDATE(idle_policy) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.idle_after_seconds; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(idle_after_seconds),UPDATE(idle_after_seconds) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.unassign_after_idle_seconds; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(unassign_after_idle_seconds),UPDATE(unassign_after_idle_seconds) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.show_bar_on_idle; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(show_bar_on_idle),UPDATE(show_bar_on_idle) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN screens.code; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(code) ON TABLE app_public.screens TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION release_screen_control(screen_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.release_screen_control(screen_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.release_screen_control(screen_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION remove_capture_source(source_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.remove_capture_source(source_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.remove_capture_source(source_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION remove_from_organization(organization_id uuid, user_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.remove_from_organization(organization_id uuid, user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.remove_from_organization(organization_id uuid, user_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION rename_capture_source(source_id uuid, label text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.rename_capture_source(source_id uuid, label text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.rename_capture_source(source_id uuid, label text) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE categories; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(name),UPDATE(name) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(organization_id) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.recurrence; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(recurrence),UPDATE(recurrence) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.recurrence_anchor; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(recurrence_anchor),UPDATE(recurrence_anchor) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.start_time; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(start_time),UPDATE(start_time) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.duration_minutes; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(duration_minutes),UPDATE(duration_minutes) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.template_project_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(template_project_id),UPDATE(template_project_id) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.sort_order; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(sort_order),UPDATE(sort_order) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.show_in_filter; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(show_in_filter),UPDATE(show_in_filter) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.is_default; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(is_default),UPDATE(is_default) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.auto_create_projects; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(auto_create_projects),UPDATE(auto_create_projects) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.auto_present; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(auto_present),UPDATE(auto_present) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.auto_present_screen_ids; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(auto_present_screen_ids),UPDATE(auto_present_screen_ids) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.auto_present_lead_minutes; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(auto_present_lead_minutes),UPDATE(auto_present_lead_minutes) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.capture_auto_record; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(capture_auto_record),UPDATE(capture_auto_record) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.capture_lead_minutes; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(capture_lead_minutes),UPDATE(capture_lead_minutes) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN categories.capture_trail_minutes; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(capture_trail_minutes),UPDATE(capture_trail_minutes) ON TABLE app_public.categories TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION reorder_categories(category_ids uuid[]); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.reorder_categories(category_ids uuid[]) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.reorder_categories(category_ids uuid[]) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION request_account_deletion(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.request_account_deletion() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.request_account_deletion() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION request_join_to_organization(organization_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.request_join_to_organization(organization_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.request_join_to_organization(organization_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION reschedule_capture(take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.reschedule_capture(take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.reschedule_capture(take_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION resend_email_verification_code(email_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.resend_email_verification_code(email_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.resend_email_verification_code(email_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION save_organization_look(organization_id uuid, key text, look jsonb, project_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.save_organization_look(organization_id uuid, key text, look jsonb, project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.save_organization_look(organization_id uuid, key text, look jsonb, project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION save_organization_output(organization_id uuid, key text, output jsonb, project_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.save_organization_output(organization_id uuid, key text, output jsonb, project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.save_organization_output(organization_id uuid, key text, output jsonb, project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION schedule_capture(project_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.schedule_capture(project_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.schedule_capture(project_id uuid, starts_at timestamp with time zone, stops_at timestamp with time zone) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION screen_by_code(p_code text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.screen_by_code(p_code text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.screen_by_code(p_code text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION screen_login_metadata(p_org_slug text, p_screen_slug text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.screen_login_metadata(p_org_slug text, p_screen_slug text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.screen_login_metadata(p_org_slug text, p_screen_slug text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION screens_over_cloud_limit(screen app_public.screens); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.screens_over_cloud_limit(screen app_public.screens) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.screens_over_cloud_limit(screen app_public.screens) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION set_capture_source_enabled(source_id uuid, is_enabled boolean); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.set_capture_source_enabled(source_id uuid, is_enabled boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.set_capture_source_enabled(source_id uuid, is_enabled boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION set_capture_stop(take_id uuid, stops_at timestamp with time zone); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.set_capture_stop(take_id uuid, stops_at timestamp with time zone) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.set_capture_stop(take_id uuid, stops_at timestamp with time zone) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION set_email_subscription_by_token(token text, category app_public.email_category, subscribed boolean); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.set_email_subscription_by_token(token text, category app_public.email_category, subscribed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.set_email_subscription_by_token(token text, category app_public.email_category, subscribed boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION set_existing_project_to_screen(screen_id uuid, project_id uuid, renderer_id text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.set_existing_project_to_screen(screen_id uuid, project_id uuid, renderer_id text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.set_existing_project_to_screen(screen_id uuid, project_id uuid, renderer_id text) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE user_email_preferences; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.user_email_preferences TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION set_my_email_subscription(category app_public.email_category, subscribed boolean); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.set_my_email_subscription(category app_public.email_category, subscribed boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.set_my_email_subscription(category app_public.email_category, subscribed boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION skip_auto_capture(project_id uuid, skip boolean); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.skip_auto_capture(project_id uuid, skip boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.skip_auto_capture(project_id uuid, skip boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION start_capture(project_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.start_capture(project_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.start_capture(project_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION stop_capture(take_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.stop_capture(take_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.stop_capture(take_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION tg__graphql_subscription(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.tg__graphql_subscription() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.tg__graphql_subscription() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION tg_user_emails__forbid_if_verified(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.tg_user_emails__forbid_if_verified() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.tg_user_emails__forbid_if_verified() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION tg_user_emails__prevent_delete_last_email(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.tg_user_emails__prevent_delete_last_email() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.tg_user_emails__prevent_delete_last_email() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION tg_user_emails__verify_account_on_verified(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.tg_user_emails__verify_account_on_verified() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.tg_user_emails__verify_account_on_verified() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION tg_users__deletion_organization_checks_and_actions(); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.tg_users__deletion_organization_checks_and_actions() FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.tg_users__deletion_organization_checks_and_actions() TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION transfer_organization_billing_contact(organization_id uuid, user_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.transfer_organization_billing_contact(organization_id uuid, user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.transfer_organization_billing_contact(organization_id uuid, user_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION transfer_organization_ownership(organization_id uuid, user_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.transfer_organization_ownership(organization_id uuid, user_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.transfer_organization_ownership(organization_id uuid, user_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION unschedule_capture(take_id uuid); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.unschedule_capture(take_id uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.unschedule_capture(take_id uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION update_screen_guest(id uuid, display_name text, passcode text, email text, is_active boolean); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.update_screen_guest(id uuid, display_name text, passcode text, email text, is_active boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.update_screen_guest(id uuid, display_name text, passcode text, email text, is_active boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE client_plugin_drafts; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.client_plugin_drafts TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_drafts.client_plugin_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(client_plugin_id) ON TABLE app_public.client_plugin_drafts TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_drafts.source; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(source),UPDATE(source) ON TABLE app_public.client_plugin_drafts TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_drafts.manifest; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(manifest),UPDATE(manifest) ON TABLE app_public.client_plugin_drafts TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION upsert_client_plugin_draft(client_plugin_id uuid, source jsonb, manifest jsonb); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.upsert_client_plugin_draft(client_plugin_id uuid, source jsonb, manifest jsonb) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.upsert_client_plugin_draft(client_plugin_id uuid, source jsonb, manifest jsonb) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION users_has_password(u app_public.users); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.users_has_password(u app_public.users) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.users_has_password(u app_public.users) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION users_primary_email(users app_public.users); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.users_primary_email(users app_public.users) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.users_primary_email(users app_public.users) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION verify_email(user_email_id uuid, token text); Type: ACL; Schema: app_public; Owner: -
--

REVOKE ALL ON FUNCTION app_public.verify_email(user_email_id uuid, token text) FROM PUBLIC;
GRANT ALL ON FUNCTION app_public.verify_email(user_email_id uuid, token text) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION uuid_timestamp_to_v7(timestamp without time zone, zero boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.uuid_timestamp_to_v7(timestamp without time zone, zero boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.uuid_timestamp_to_v7(timestamp without time zone, zero boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION uuid_timestamptz_to_v7(timestamp with time zone, zero boolean); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.uuid_timestamptz_to_v7(timestamp with time zone, zero boolean) FROM PUBLIC;
GRANT ALL ON FUNCTION public.uuid_timestamptz_to_v7(timestamp with time zone, zero boolean) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION uuid_v7_to_timestamp(uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.uuid_v7_to_timestamp(uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.uuid_v7_to_timestamp(uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: FUNCTION uuid_v7_to_timestamptz(uuid); Type: ACL; Schema: public; Owner: -
--

REVOKE ALL ON FUNCTION public.uuid_v7_to_timestamptz(uuid) FROM PUBLIC;
GRANT ALL ON FUNCTION public.uuid_v7_to_timestamptz(uuid) TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE organization_memberships; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.organization_memberships TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE capture_mixes; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,INSERT,DELETE ON TABLE app_public.capture_mixes TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN capture_mixes.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(name) ON TABLE app_public.capture_mixes TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN capture_mixes.mix; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(mix) ON TABLE app_public.capture_mixes TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN capture_mixes.made_default_at; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(made_default_at) ON TABLE app_public.capture_mixes TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE capture_track_versions; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,INSERT,DELETE,UPDATE ON TABLE app_public.capture_track_versions TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE client_plugin_versions; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.client_plugin_versions TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_versions.client_plugin_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(client_plugin_id) ON TABLE app_public.client_plugin_versions TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_versions.version; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(version) ON TABLE app_public.client_plugin_versions TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_versions.manifest; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(manifest) ON TABLE app_public.client_plugin_versions TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugin_versions.source; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(source) ON TABLE app_public.client_plugin_versions TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE client_plugins; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugins.owner_organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(owner_organization_id) ON TABLE app_public.client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugins.handle; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(handle) ON TABLE app_public.client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugins.title; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(title),UPDATE(title) ON TABLE app_public.client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugins.description; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(description),UPDATE(description) ON TABLE app_public.client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN client_plugins.visibility; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(visibility),UPDATE(visibility) ON TABLE app_public.client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE cloud_connections; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.cloud_connections TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN cloud_connections.target_organization_slug; Type: ACL; Schema: app_public; Owner: -
--

GRANT UPDATE(target_organization_slug) ON TABLE app_public.cloud_connections TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE cloud_sync_runs; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.cloud_sync_runs TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE media_audio_metadata; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.media_audio_metadata TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE media_dependencies; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.media_dependencies TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN media_dependencies.parent_media_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(parent_media_id) ON TABLE app_public.media_dependencies TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN media_dependencies.child_media_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(child_media_id) ON TABLE app_public.media_dependencies TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE media_image_metadata; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.media_image_metadata TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE media_image_sizes; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.media_image_sizes TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE media_video_metadata; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.media_video_metadata TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE organization_active_devices; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_active_devices.organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(organization_id) ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_active_devices.iroh_endpoint_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(iroh_endpoint_id) ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_active_devices.iroh_ticket; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(iroh_ticket),UPDATE(iroh_ticket) ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_active_devices.active_project_ids; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(active_project_ids),UPDATE(active_project_ids) ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_active_devices.updated_at; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(updated_at),UPDATE(updated_at) ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_active_devices.host_session_cookie; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(host_session_cookie),UPDATE(host_session_cookie) ON TABLE app_public.organization_active_devices TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE organization_client_plugins; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.organization_client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_client_plugins.organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(organization_id) ON TABLE app_public.organization_client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_client_plugins.client_plugin_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(client_plugin_id) ON TABLE app_public.organization_client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_client_plugins.pinned_version_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(pinned_version_id),UPDATE(pinned_version_id) ON TABLE app_public.organization_client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN organization_client_plugins.enabled; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(enabled),UPDATE(enabled) ON TABLE app_public.organization_client_plugins TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE organization_join_requests; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.organization_join_requests TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE organization_looks; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.organization_looks TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE organization_outputs; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.organization_outputs TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE project_medias; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.project_medias TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN project_medias.project_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(project_id) ON TABLE app_public.project_medias TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN project_medias.media_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(media_id) ON TABLE app_public.project_medias TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN project_medias.plugin_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(plugin_id) ON TABLE app_public.project_medias TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE project_tags; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.project_tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN project_tags.project_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(project_id) ON TABLE app_public.project_tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN project_tags.tag_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(tag_id) ON TABLE app_public.project_tags TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE screen_active_controllers; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.screen_active_controllers TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE screen_control_requests; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.screen_control_requests TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE screen_heartbeats; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT ON TABLE app_public.screen_heartbeats TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE tags; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN tags.name; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(name),UPDATE(name) ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN tags.description; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(description),UPDATE(description) ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN tags.background_color; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(background_color),UPDATE(background_color) ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN tags.foreground_color; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(foreground_color),UPDATE(foreground_color) ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN tags.variant; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(variant),UPDATE(variant) ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: COLUMN tags.organization_id; Type: ACL; Schema: app_public; Owner: -
--

GRANT INSERT(organization_id) ON TABLE app_public.tags TO theopenpresenter_alt4_visitor;


--
-- Name: TABLE user_authentications; Type: ACL; Schema: app_public; Owner: -
--

GRANT SELECT,DELETE ON TABLE app_public.user_authentications TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: app_hidden; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 IN SCHEMA app_hidden GRANT SELECT,USAGE ON SEQUENCES TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: app_hidden; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 IN SCHEMA app_hidden GRANT ALL ON FUNCTIONS TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: app_public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 IN SCHEMA app_public GRANT SELECT,USAGE ON SEQUENCES TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: app_public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 IN SCHEMA app_public GRANT ALL ON FUNCTIONS TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR SEQUENCES; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 IN SCHEMA public GRANT SELECT,USAGE ON SEQUENCES TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: public; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 IN SCHEMA public GRANT ALL ON FUNCTIONS TO theopenpresenter_alt4_visitor;


--
-- Name: DEFAULT PRIVILEGES FOR FUNCTIONS; Type: DEFAULT ACL; Schema: -; Owner: -
--

ALTER DEFAULT PRIVILEGES FOR ROLE theopenpresenter_alt4 REVOKE ALL ON FUNCTIONS FROM PUBLIC;


--
-- PostgreSQL database dump complete
--

\unrestrict e4qBCrHfDD44mCAKRj1oJBKEakODqCevmrl0LG1CQhwvUsX9SfqhDMuajAWNc7S

