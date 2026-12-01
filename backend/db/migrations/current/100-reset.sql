drop trigger if exists _250_reset_auto_created_through on app_public.categories;
drop function if exists app_private.tg_categories__reset_auto_created_through();

alter table app_public.categories
  drop column if exists auto_create_projects,
  drop column if exists auto_created_through;

comment on table app_public.categories is E'Categories data\n@cloudSync';
