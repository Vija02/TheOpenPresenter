--! Previous: sha1:d9999a386e75a0cd755ed6c2852f8921f5bfdf5b
--! Hash: sha1:c62a0b74e530d0a1869852a3dddce1f06602dfc8

--! split: 100-reset.sql
-- Drops everything the files after this create, so the set re-runs cleanly

drop function if exists app_public.ensure_practice_organization();
drop function if exists app_private.ensure_practice_organization(uuid);
drop function if exists app_public.merge_onboarding_data(jsonb);
drop function if exists app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean);
-- The signature before this migration
drop function if exists app_public.create_organization(public.citext, text, app_public.organization_type, boolean);

--! split: 300-organizations-is-practice.sql
alter table app_public.organizations
  add column if not exists is_practice boolean not null default false;

comment on column app_public.organizations.is_practice is
  E'A private space made during onboarding for the user to try things in.';

--! split: 400-default-categories.sql
-- Lets create_organization leave out the default categories

create or replace function app_private.tg_organizations__create_default_category() returns trigger as $$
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
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

--! split: 900-create-organization.sql
-- Onboarding creates orgs without the default categories: the first service
-- the user sets up creates them from their own schedule instead.

create function app_public.create_organization(
  slug public.citext,
  name text,
  organization_type app_public.organization_type default 'venue'::app_public.organization_type,
  is_public boolean default false,
  with_default_categories boolean default true
) returns app_public.organizations
  language plpgsql security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
  as $$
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
  insert into app_public.organizations (slug, name, organization_type, is_public)
    values (
      create_organization.slug,
      create_organization.name,
      create_organization.organization_type,
      create_organization.is_public
    )
    returning * into v_org;
  perform set_config('app.skip_default_categories', '', true);
  insert into app_public.organization_memberships (organization_id, user_id, is_owner, is_billing_contact)
    values (v_org.id, app_public.current_user_id(), true, true);
  return v_org;
end;
$$;

revoke all on function app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean) from public;
grant all on function app_public.create_organization(public.citext, text, app_public.organization_type, boolean, boolean) to :DATABASE_VISITOR;

--! split: 910-merge-onboarding-data.sql
-- Different screens save different answers; merging keeps one from wiping another

create function app_public.merge_onboarding_data(patch jsonb)
returns app_public.users as $$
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
$$ language plpgsql volatile;

grant execute on function app_public.merge_onboarding_data(jsonb) to :DATABASE_VISITOR;

comment on function app_public.merge_onboarding_data(jsonb) is
  E'Merges the given keys into the current user''s onboarding data.';

--! split: 920-practice-organization.sql
-- Everyone gets a private space to try things in, whichever way they first join

create function app_private.ensure_practice_organization(user_id uuid)
returns app_public.organizations
  language plpgsql security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
  as $$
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

revoke all on function app_private.ensure_practice_organization(uuid) from public;

create function app_public.ensure_practice_organization()
returns app_public.organizations
  language plpgsql volatile security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
  as $$
begin
  if app_public.current_user_id() is null then
    raise exception 'You must log in to create an organization' using errcode = 'LOGIN';
  end if;
  return app_private.ensure_practice_organization(app_public.current_user_id());
end;
$$;

revoke all on function app_public.ensure_practice_organization() from public;
grant execute on function app_public.ensure_practice_organization() to :DATABASE_VISITOR;

comment on function app_public.ensure_practice_organization() is
  E'Returns the current user''s practice space, making it first if they have none.';

--! split: 930-practice-on-join.sql
-- Joining by invite or approved request also gives them a practice space

create or replace function app_public.accept_invitation_to_organization(invitation_id uuid, code text default null)
  returns void
  language plpgsql security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
  as $$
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

create or replace function app_public.accept_join_request_to_organization(request_id uuid)
  returns void
  language plpgsql security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
  as $$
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

--! split: 940-account-deletion.sql
create or replace function app_public.tg_users__deletion_organization_checks_and_actions() returns trigger
  language plpgsql
  as $$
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
