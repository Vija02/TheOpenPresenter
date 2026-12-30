--! Previous: sha1:75f32936ecc69ba3b62b50cf3ea828632d8f9e84
--! Hash: sha1:8bd31a72606aee523d485e21a5ebbac21a268522

--! split: 1-current.sql
-- A system file goes an hour after its last link, and only if still unlinked
-- then: undoing a scene delete, or a link the server adds late, keeps it
create or replace function app_private.tg_project_medias__cleanup_unused_media() returns trigger
  language plpgsql
  security definer
  set search_path to 'pg_catalog', 'public', 'pg_temp'
as $$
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

-- Links every project's files from what its document uses
select graphile_worker.add_job(
  'projects__link_document_media',
  job_key => 'projects__link_document_media'
);
