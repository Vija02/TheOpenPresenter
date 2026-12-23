--! Previous: sha1:15824f86c77a1186835e1d0dcdafb5cfab383ace
--! Hash: sha1:4f3e0530257bb4688c3389f8fadaa706d7c64d9d

--! split: 100-reset.sql
drop table if exists app_public.capture_mixes cascade;

--! split: 300-capture-mixes.sql
create table app_public.capture_mixes (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references app_public.organizations(id) on delete cascade,
  take_id uuid not null references app_public.capture_takes(id) on delete cascade,
  -- The app allows 60; syncing can add " (conflicted copy)"
  name text not null check (length(name) between 1 and 200),
  mix jsonb not null check (jsonb_typeof(mix) = 'object'),
  
  made_default_at timestamptz,
  created_by uuid default app_public.current_user_id()
    references app_public.users(id) on delete set null,

  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index on app_public.capture_mixes (organization_id);
create index on app_public.capture_mixes (take_id);
create index on app_public.capture_mixes (created_by);

comment on table app_public.capture_mixes is
  E'@cloudSync\n@cloudSyncCopyLabel name\nA saved way to hear a recording, shared with its organization.';
comment on column app_public.capture_mixes.mix is
  E'Versioned, with a section per kind of thing it sets: `audio` first.';
comment on column app_public.capture_mixes.made_default_at is
  E'The recording opens with the mix made default most recently.';

create trigger _100_timestamps
  before insert or update on app_public.capture_mixes
  for each row execute procedure app_private.tg__timestamps();

grant select, insert, delete on app_public.capture_mixes to :DATABASE_VISITOR;
grant update (name, mix, made_default_at) on app_public.capture_mixes to :DATABASE_VISITOR;

--! split: 800-capture-mixes-policies.sql
alter table app_public.capture_mixes enable row level security;

create policy select_for_org_member on app_public.capture_mixes
  for select using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );
create policy insert_for_org_member on app_public.capture_mixes
  for insert with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and (created_by is null or created_by = app_public.current_user_id())
    and take_id in (
      select t.id from app_public.capture_takes t
       where t.organization_id = capture_mixes.organization_id
    )
  );
create policy update_for_org_member on app_public.capture_mixes
  for update using (
    organization_id in (select app_public.current_user_member_organization_ids())
  ) with check (
    organization_id in (select app_public.current_user_member_organization_ids())
    and take_id in (
      select t.id from app_public.capture_takes t
       where t.organization_id = capture_mixes.organization_id
    )
  );
create policy delete_for_org_member on app_public.capture_mixes
  for delete using (
    organization_id in (select app_public.current_user_member_organization_ids())
  );
