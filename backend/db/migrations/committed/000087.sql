--! Previous: sha1:ebce3b125dd783d0bdfde5f0152b6c5227e4d517
--! Hash: sha1:d35e435d39f4a35483320f5d053e3131b312833e

--! split: 1-current.sql
-- Columns are added in place: dropping them would drop the view and its grants
alter table app_private.renderer_sessions
  add column if not exists source text not null default 'cloud'
    check (source in ('cloud', 'studio')),
  -- Null when unknown
  add column if not exists offline_seconds integer,
  -- Studio side: when the cloud got it, and whether its project came along
  add column if not exists synced_at timestamptz,
  add column if not exists synced_with_project boolean not null default false;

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
    rs.offline_seconds
  from app_private.renderer_sessions rs
  join app_public.organizations o on o.id = rs.organization_id;
