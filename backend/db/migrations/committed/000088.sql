--! Previous: sha1:d35e435d39f4a35483320f5d053e3131b312833e
--! Hash: sha1:aba28efaaf538d6594739d705ed921b91ab6b9da

--! split: 1-current.sql
-- Set here and not by the join, as this table syncs and media tags don't
create or replace function app_private.tg_capture_track_versions__tag_media() returns trigger as $$
begin
  update app_public.medias
    set tags = tags || array(
      select t from unnest(array['recording', 'camera']) t where t <> all(tags)
    )
    where id = NEW.media_id and not tags @> array['recording', 'camera'];
  return NEW;
end;
$$ language plpgsql volatile security definer set search_path to pg_catalog, public, pg_temp;

drop trigger if exists _500_tag_media on app_public.capture_track_versions;
create trigger _500_tag_media
  after insert on app_public.capture_track_versions
  for each row execute procedure app_private.tg_capture_track_versions__tag_media();

update app_public.medias m
  set tags = tags || array(
    select t from unnest(array['recording', 'camera']) t where t <> all(tags)
  )
  where not tags @> array['recording', 'camera']
    and exists (
      select 1 from app_public.capture_track_versions v where v.media_id = m.id
    );
