--! Previous: sha1:c62a0b74e530d0a1869852a3dddce1f06602dfc8
--! Hash: sha1:8619cc5e5b7a96a3215c26f23d23e246409f5e3f

--! split: 1-current.sql
-- Enter migration here

--! split: 100-reset.sql
drop trigger if exists _250_reset_auto_created_through on app_public.categories;
drop function if exists app_private.tg_categories__reset_auto_created_through();

alter table app_public.categories
  drop column if exists auto_create_projects,
  drop column if exists auto_created_through;

comment on table app_public.categories is E'Categories data\n@cloudSync';

--! split: 300-category-auto-create.sql
-- (drops live in 100-reset.sql)
alter table app_public.categories
  add column auto_create_projects boolean not null default false,
  add column auto_created_through date;

grant
  insert(auto_create_projects),
  update(auto_create_projects)
  on app_public.categories to :DATABASE_VISITOR;

comment on column app_public.categories.auto_create_projects is
  E'Make the next project in this category the day after the last one, from its schedule.';
comment on column app_public.categories.auto_created_through is
  E'@omit\nThe latest date a project was made for automatically, so one that was deleted isn''t made again.';

-- The setting syncs; what each side has made doesn't
comment on table app_public.categories is
  E'Categories data\n@cloudSync\n@cloudSyncOmit auto_created_through';

-- A new schedule can land before the last one made, so it starts afresh
create function app_private.tg_categories__reset_auto_created_through() returns trigger as $$
begin
  NEW.auto_created_through = null;
  return NEW;
end;
$$ language plpgsql volatile set search_path to pg_catalog, public, pg_temp;

create trigger _250_reset_auto_created_through
  before update of recurrence, recurrence_anchor on app_public.categories
  for each row
  when (
    (OLD.recurrence, OLD.recurrence_anchor)
      is distinct from (NEW.recurrence, NEW.recurrence_anchor)
  )
  execute procedure app_private.tg_categories__reset_auto_created_through();
