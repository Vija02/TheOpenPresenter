--! Previous: sha1:192cb84585bb67bea1fe5610cee2341b813794f8
--! Hash: sha1:edfad4bd5852235fc89ce5ecf054f138260d46f2

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
alter table app_public.categories
  drop column if exists auto_present,
  drop column if exists auto_present_screen_ids,
  drop column if exists auto_present_lead_minutes,
  drop column if exists auto_presented_through;

--! split: 300-category-auto-present.sql
alter table app_public.categories
  add column auto_present boolean not null default false,
  -- Screens keep their id on both sides of cloud sync, so these sync as they are
  add column auto_present_screen_ids uuid[] not null default '{}',
  add column auto_present_lead_minutes integer not null default 30
    check (auto_present_lead_minutes between 0 and 720),
  add column auto_presented_through timestamptz;

comment on column app_public.categories.auto_present is
  E'Before each project in this category starts, show it on `auto_present_screen_ids`.';
comment on column app_public.categories.auto_present_lead_minutes is
  E'How many minutes before the start to switch the screens.';
comment on column app_public.categories.auto_presented_through is
  E'@omit\nStart of the last project shown, so each is switched to once.';

-- Each side keeps its own record of what it presented
comment on table app_public.categories is E'Categories data\n@cloudSync\n@cloudSyncOmit auto_created_through auto_presented_through';

grant
  insert(auto_present, auto_present_screen_ids, auto_present_lead_minutes),
  update(auto_present, auto_present_screen_ids, auto_present_lead_minutes)
  on app_public.categories to :DATABASE_VISITOR;
