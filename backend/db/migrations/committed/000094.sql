--! Previous: sha1:4f3e0530257bb4688c3389f8fadaa706d7c64d9d
--! Hash: sha1:0aaeaf45b5bfa1bf7cd0680a7a995200fcf604b9

--! split: 100-reset.sql
drop trigger if exists _200_enforce_screen_limit on app_public.screens;
drop function if exists app_private.tg_screens__enforce_limit() cascade;
drop function if exists app_public.organizations_screen_limit(app_public.organizations) cascade;
drop function if exists app_hidden.organization_screen_limit(uuid) cascade;
drop function if exists app_public.organizations_plan(app_public.organizations) cascade;
drop function if exists app_hidden.organization_plan(uuid) cascade;
drop function if exists app_public.screens_over_cloud_limit(app_public.screens) cascade;
drop table if exists app_private.cloud_sync_rejections;
drop function if exists app_public.organizations_billing_url(app_public.organizations) cascade;
alter table app_public.cloud_connections drop column if exists cloud_plan;
alter table app_public.cloud_connections drop column if exists cloud_plan_checked_at;

--! split: 300-cloud-connection-limits.sql
-- (drops live in 100-reset.sql)

-- The linked cloud organization's plan, copied on every sync. Kept while
-- offline; null until the cloud first answers, so nothing is blocked on a
-- guess.
alter table app_public.cloud_connections
  add column cloud_plan text null,
  add column cloud_plan_checked_at timestamptz null;

comment on column app_public.cloud_connections.cloud_plan is
  E'@omit create,update\nThe linked cloud organization''s plan, refreshed on every sync. Null when unknown.';
comment on column app_public.cloud_connections.cloud_plan_checked_at is
  E'@omit create,update\nWhen `cloud_plan` was last read from the cloud.';

/*
 * Local rows the cloud refused on the last push, and why, so they can be
 * shown instead of failing quietly. Replaced on every push of the table.
 */
create table app_private.cloud_sync_rejections (
  cloud_connection_id uuid not null
    references app_public.cloud_connections (id) on delete cascade,
  entity text not null,
  row_key jsonb not null,
  -- The cloud's error code, e.g. LIMIT; null when it gave none
  code text null,
  reason text not null,
  rejected_at timestamptz not null default now(),
  primary key (cloud_connection_id, entity, row_key)
);
alter table app_private.cloud_sync_rejections enable row level security;

--! split: 400-screen-limit.sql
/*
 * The organization's plan, where plan limits are decided from:
 *
 * - Where billing is on (the cloud; the server sets `app.billing_enabled`
 *   when Stripe is configured): from its billing. Any subscription, Lifetime
 *   or sponsorship is 'business', otherwise 'free'.
 * - Elsewhere (Studio): the linked cloud organization's plan, copied on
 *   sync and kept while offline.
 * - Null when unknown (never linked, self-hosted, or the cloud hasn't
 *   answered yet), which means no limits.
 */
create function app_hidden.organization_plan(org_id uuid) returns text
language sql stable security definer
set search_path to pg_catalog, public, pg_temp
as $$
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

create function app_public.organizations_plan(org app_public.organizations) returns text
language sql stable
as $$
  -- Members only: it tells whether the organization pays
  select app_hidden.organization_plan(org.id)
  where org.id in (select app_public.current_user_member_organization_ids());
$$;

grant execute on function app_public.organizations_plan(app_public.organizations) to :DATABASE_VISITOR;

comment on function app_public.organizations_plan(app_public.organizations) is
  E'The plan its limits come from: ''free'' or ''business''. Null when unknown, which means no limits.';

/* Plan limits: one function each, all decided from the plan. */
create function app_hidden.organization_screen_limit(org_id uuid) returns int
language sql stable
as $$
  select case app_hidden.organization_plan(org_id)
    when 'free' then 3
  end;
$$;

create function app_public.organizations_screen_limit(org app_public.organizations) returns int
language sql stable
as $$
  -- Members only: it tells whether the organization pays
  select app_hidden.organization_screen_limit(org.id)
  where org.id in (select app_public.current_user_member_organization_ids());
$$;

grant execute on function app_public.organizations_screen_limit(app_public.organizations) to :DATABASE_VISITOR;

comment on function app_public.organizations_screen_limit(app_public.organizations) is
  E'How many virtual screens this organization can have, or null for no limit.';

/*
 * A screen made here that the cloud refused because its plan is full. It
 * works here, but isn't on the cloud.
 */
create function app_public.screens_over_cloud_limit(screen app_public.screens) returns boolean
language sql stable security definer
set search_path to pg_catalog, public, pg_temp
as $$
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

grant execute on function app_public.screens_over_cloud_limit(app_public.screens) to :DATABASE_VISITOR;

comment on function app_public.screens_over_cloud_limit(app_public.screens) is
  E'True when the cloud refused this screen because its plan''s screen limit is reached.';

/*
 * Where to upgrade: the cloud organization's billing page when linked, else
 * null for this server's own.
 */
create function app_public.organizations_billing_url(org app_public.organizations) returns text
language sql stable security definer
set search_path to pg_catalog, public, pg_temp
as $$
  select rtrim(c.host, '/') || '/o/' || c.target_organization_slug || '/billing'
  from app_public.cloud_connections c
  where c.organization_id = org.id
    and c.target_organization_slug is not null
    and org.id in (select app_public.current_user_member_organization_ids());
$$;

grant execute on function app_public.organizations_billing_url(app_public.organizations) to :DATABASE_VISITOR;

comment on function app_public.organizations_billing_url(app_public.organizations) is
  E'The billing page of the linked cloud organization, or null to use this server''s own.';

-- Only blocks new screens; orgs already over the limit keep theirs.
create function app_private.tg_screens__enforce_limit() returns trigger
language plpgsql volatile security definer
set search_path to pg_catalog, public, pg_temp
as $$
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

create trigger _200_enforce_screen_limit
  before insert on app_public.screens
  for each row
  execute procedure app_private.tg_screens__enforce_limit();
