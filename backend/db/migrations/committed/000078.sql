--! Previous: sha1:5dd304321ce58a84b83150f843a6bef15110039c
--! Hash: sha1:6d7e099a514104e8192db92a33507c7bfdd2285f

--! split: 1-current.sql
-- Keyed by (organization_id, key) on both sides. When a row changed on both,
-- the cloud's version wins and ours is kept under a new key
alter table app_public.organization_looks alter column key set default gen_random_uuid()::text;
alter table app_public.organization_outputs alter column key set default gen_random_uuid()::text;

comment on table app_public.organization_looks is
  E'An organization''s looks, copied into each project by the server.\n@cloudSync\n@cloudSyncCopyLabel look.name';
comment on table app_public.organization_outputs is
  E'An organization''s outputs, copied into each project by the server. Main is key `1`.\n@cloudSync\n@cloudSyncCopyLabel output.name';

select app_private.attach_cloud_sync_hints();
