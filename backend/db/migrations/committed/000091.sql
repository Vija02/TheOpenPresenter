--! Previous: sha1:41e71eec10bdf6d70dd3b25a5b5eccfc04368e06
--! Hash: sha1:37e7a94fe784461e7314a15dc2f1a2d67362ab7a

--! split: 1-current.sql
comment on column app_private.renderer_sessions.source is
  E'Where the project was served from: the cloud, or Studio in local mode.';

alter table app_private.renderer_sessions
  add column if not exists client text
    check (client in ('web', 'studio', 'mobile', 'tv', 'screen_app')),
  add column if not exists app_version text,
  add column if not exists browser text,
  add column if not exists browser_version text,
  add column if not exists os text,
  add column if not exists device_type text;

create or replace view app_private.renderer_session_durations as
  select
    rs.id,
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
    o.slug = 'demo' as is_demo,
    extract(
      epoch from coalesce(rs.ended_at, rs.last_seen_at) - rs.started_at
    )::int as duration_seconds,
    rs.source,
    rs.offline_seconds,
    rs.client,
    rs.app_version,
    rs.browser,
    rs.browser_version,
    rs.os,
    rs.device_type
  from app_private.renderer_sessions rs
  join app_public.organizations o on o.id = rs.organization_id;
